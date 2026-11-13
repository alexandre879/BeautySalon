from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator
from django.db import models

from apps.core.fields import TranslatedField
from apps.core.models import TenantOwnedModel, TimeStampedModel
from apps.tenants.models import hex_color


class Employee(TenantOwnedModel):
    name = TranslatedField()
    slug = models.SlugField(max_length=100)
    title = TranslatedField(help_text="e.g. 'Senior colourist'")
    bio = TranslatedField()
    specializations = TranslatedField(help_text="Comma-separated list shown as tags")
    years_experience = models.PositiveSmallIntegerField(null=True, blank=True, validators=[MaxValueValidator(80)])
    photo = models.ForeignKey("cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    color = models.CharField(max_length=7, default="#B08D57", validators=[hex_color], help_text="Calendar colour")
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=32, blank=True)
    instagram_url = models.URLField(blank=True)
    services = models.ManyToManyField("catalog.Service", through="EmployeeService", related_name="employees", blank=True)
    is_active = models.BooleanField(default=True, help_text="Inactive employees cannot be booked")
    is_bookable_online = models.BooleanField(default=True)
    show_on_website = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]
        constraints = [models.UniqueConstraint(fields=["tenant", "slug"], name="unique_employee_slug")]
        indexes = [models.Index(fields=["tenant", "is_active", "order"])]

    def __str__(self):
        return self.slug


class EmployeeService(TimeStampedModel):
    """Which services an employee performs, with optional personal price/duration."""

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="service_links")
    service = models.ForeignKey("catalog.Service", on_delete=models.CASCADE, related_name="employee_links")
    price_override = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    duration_override = models.PositiveIntegerField(null=True, blank=True, validators=[MaxValueValidator(12 * 60)])

    class Meta:
        constraints = [models.UniqueConstraint(fields=["employee", "service"], name="unique_employee_service")]

    def clean(self):
        if self.employee.tenant_id != self.service.tenant_id:
            raise ValidationError("Employee and service must belong to the same salon.")


class WorkingHours(TimeStampedModel):
    """Recurring weekly working window. Several windows per day allow split shifts."""

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="working_hours")
    weekday = models.PositiveSmallIntegerField(validators=[MaxValueValidator(6)], help_text="0 = Monday")
    start_time = models.TimeField()
    end_time = models.TimeField()

    class Meta:
        ordering = ["weekday", "start_time"]
        verbose_name_plural = "working hours"
        constraints = [
            models.CheckConstraint(condition=models.Q(start_time__lt=models.F("end_time")), name="working_hours_valid_range")
        ]

    def clean(self):
        if self.start_time and self.end_time and self.start_time >= self.end_time:
            raise ValidationError("End time must be after start time.")


class BreakTime(TimeStampedModel):
    """Recurring weekly break (e.g. lunch)."""

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="breaks")
    weekday = models.PositiveSmallIntegerField(validators=[MaxValueValidator(6)])
    start_time = models.TimeField()
    end_time = models.TimeField()
    label = models.CharField(max_length=60, blank=True)

    class Meta:
        ordering = ["weekday", "start_time"]
        constraints = [
            models.CheckConstraint(condition=models.Q(start_time__lt=models.F("end_time")), name="break_valid_range")
        ]

    def clean(self):
        if self.start_time and self.end_time and self.start_time >= self.end_time:
            raise ValidationError("End time must be after start time.")


class TimeOff(TimeStampedModel):
    """Days off, vacations or blocked time for one employee."""

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="time_off")
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    reason = models.CharField(max_length=120, blank=True)

    class Meta:
        ordering = ["starts_at"]
        verbose_name_plural = "time off"
        indexes = [models.Index(fields=["employee", "starts_at", "ends_at"])]
        constraints = [
            models.CheckConstraint(condition=models.Q(starts_at__lt=models.F("ends_at")), name="time_off_valid_range")
        ]

    def clean(self):
        if self.starts_at and self.ends_at and self.starts_at >= self.ends_at:
            raise ValidationError("End must be after start.")
