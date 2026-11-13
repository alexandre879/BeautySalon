from collections import defaultdict

from django.db import transaction
from rest_framework import serializers

from apps.catalog.models import Service
from apps.catalog.serializers import SlugMixin
from apps.core.serializers import TenantModelSerializer, TenantScopedPrimaryKeyRelatedField

from .models import BreakTime, Employee, EmployeeService, TimeOff, WorkingHours


class EmployeeSerializer(SlugMixin, TenantModelSerializer):
    services = TenantScopedPrimaryKeyRelatedField(model=Service, many=True, required=False)
    has_account = serializers.SerializerMethodField()
    upcoming_appointments = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = Employee
        fields = [
            "id", "name", "slug", "title", "bio", "specializations", "years_experience", "photo", "color", "email",
            "phone", "instagram_url", "services", "is_active", "is_bookable_online", "show_on_website", "order",
            "has_account", "upcoming_appointments", "created_at",
        ]
        read_only_fields = ["created_at"]
        extra_kwargs = {"slug": {"required": False, "allow_blank": True}}

    def get_has_account(self, obj):
        return hasattr(obj, "membership") and obj.membership is not None

    def validate_name(self, value):
        if not value:
            raise serializers.ValidationError("Enter the specialist's name in at least one language.")
        return value

    def validate(self, attrs):
        tenant = self.context["tenant"]
        if self.instance is None:
            plan = tenant.plan
            if plan and plan.max_employees is not None:
                if Employee.objects.filter(tenant=tenant).count() >= plan.max_employees:
                    raise serializers.ValidationError(
                        {"detail": f"Your plan allows up to {plan.max_employees} specialists. Upgrade to add more."}
                    )
        return attrs

    def _sync_services(self, employee, services):
        wanted = {s.pk for s in services}
        EmployeeService.objects.filter(employee=employee).exclude(service_id__in=wanted).delete()
        existing = set(EmployeeService.objects.filter(employee=employee).values_list("service_id", flat=True))
        EmployeeService.objects.bulk_create(
            [EmployeeService(employee=employee, service_id=sid) for sid in wanted - existing]
        )

    @transaction.atomic
    def create(self, validated_data):
        services = validated_data.pop("services", None)
        self._ensure_slug(validated_data)
        employee = Employee.objects.create(**validated_data)
        if services is not None:
            self._sync_services(employee, services)
        return employee

    @transaction.atomic
    def update(self, instance, validated_data):
        services = validated_data.pop("services", None)
        self._ensure_slug(validated_data, instance)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        instance.save()
        if services is not None:
            self._sync_services(instance, services)
        return instance


class WindowSerializer(serializers.Serializer):
    weekday = serializers.IntegerField(min_value=0, max_value=6)
    start_time = serializers.TimeField(format="%H:%M")
    end_time = serializers.TimeField(format="%H:%M")
    label = serializers.CharField(max_length=60, required=False, allow_blank=True)

    def validate(self, attrs):
        if attrs["start_time"] >= attrs["end_time"]:
            raise serializers.ValidationError("End time must be after start time.")
        return attrs


def _check_no_overlap(windows, label):
    by_day = defaultdict(list)
    for w in windows:
        by_day[w["weekday"]].append((w["start_time"], w["end_time"]))
    for day, items in by_day.items():
        items.sort()
        for (s1, e1), (s2, _e2) in zip(items, items[1:]):
            if s2 < e1:
                raise serializers.ValidationError({label: [f"Overlapping time ranges on day {day}."]})


class ScheduleSerializer(serializers.Serializer):
    working_hours = WindowSerializer(many=True)
    breaks = WindowSerializer(many=True, required=False)

    def validate(self, attrs):
        _check_no_overlap(attrs["working_hours"], "working_hours")
        _check_no_overlap(attrs.get("breaks", []), "breaks")
        return attrs

    @staticmethod
    def for_employee(employee):
        return {
            "working_hours": [
                {"weekday": w.weekday, "start_time": w.start_time.strftime("%H:%M"), "end_time": w.end_time.strftime("%H:%M")}
                for w in employee.working_hours.all()
            ],
            "breaks": [
                {"weekday": b.weekday, "start_time": b.start_time.strftime("%H:%M"), "end_time": b.end_time.strftime("%H:%M"),
                 "label": b.label}
                for b in employee.breaks.all()
            ],
        }

    @transaction.atomic
    def save_for(self, employee):
        data = self.validated_data
        WorkingHours.objects.filter(employee=employee).delete()
        BreakTime.objects.filter(employee=employee).delete()
        WorkingHours.objects.bulk_create(
            [WorkingHours(employee=employee, weekday=w["weekday"], start_time=w["start_time"], end_time=w["end_time"])
             for w in data["working_hours"]]
        )
        BreakTime.objects.bulk_create(
            [BreakTime(employee=employee, weekday=b["weekday"], start_time=b["start_time"], end_time=b["end_time"],
                       label=b.get("label", "")) for b in data.get("breaks", [])]
        )


class TimeOffSerializer(TenantModelSerializer):
    employee = TenantScopedPrimaryKeyRelatedField(model=Employee)

    class Meta:
        model = TimeOff
        fields = ["id", "employee", "starts_at", "ends_at", "reason", "created_at"]
        read_only_fields = ["created_at"]

    def validate(self, attrs):
        start = attrs.get("starts_at", getattr(self.instance, "starts_at", None))
        end = attrs.get("ends_at", getattr(self.instance, "ends_at", None))
        if start and end and start >= end:
            raise serializers.ValidationError({"ends_at": ["End must be after start."]})
        return attrs
