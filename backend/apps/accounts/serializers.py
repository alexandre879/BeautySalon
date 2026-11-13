from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.core.permissions import permissions_for_role
from apps.core.serializers import TenantScopedPrimaryKeyRelatedField
from apps.staff.models import Employee

from .models import Membership, User


class UserSerializer(serializers.ModelSerializer):
    is_superadmin = serializers.BooleanField(source="is_superuser", read_only=True)

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "phone", "preferred_language", "is_superadmin", "date_joined", "last_login"]
        read_only_fields = ["id", "email", "is_superadmin", "date_joined", "last_login"]

    def validate_preferred_language(self, value):
        if value not in ("ka", "en", "ru"):
            raise serializers.ValidationError("Unsupported language.")
        return value


def membership_payload(m: Membership) -> dict:
    t = m.tenant
    return {
        "tenant": {"id": str(t.pk), "slug": t.slug, "name": t.name, "status": t.status, "is_demo": t.is_demo},
        "role": m.role,
        "employee_id": m.employee_id,
        "permissions": sorted(permissions_for_role(m.role)),
    }


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(trim_whitespace=False, max_length=256)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False)
    new_password = serializers.CharField(trim_whitespace=False, max_length=256)

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({"current_password": ["Current password is incorrect."]})
        validate_password(attrs["new_password"], user)
        return attrs


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(trim_whitespace=False, max_length=256)


class TeamMemberSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    last_login = serializers.DateTimeField(source="user.last_login", read_only=True)
    employee = TenantScopedPrimaryKeyRelatedField(model=Employee, required=False, allow_null=True)

    class Meta:
        model = Membership
        fields = ["id", "email", "full_name", "role", "employee", "is_active", "last_login", "created_at"]
        read_only_fields = ["created_at"]

    def validate_employee(self, value):
        if value is None:
            return value
        qs = Membership.objects.filter(employee=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("This specialist profile is already linked to another account.")
        return value


class TeamInviteSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(choices=Membership.Role.choices)
    employee = TenantScopedPrimaryKeyRelatedField(model=Employee, required=False, allow_null=True)
    password = serializers.CharField(trim_whitespace=False, required=False, allow_blank=True, max_length=256)

    def validate(self, attrs):
        if attrs.get("employee") and Membership.objects.filter(employee=attrs["employee"]).exists():
            raise serializers.ValidationError({"employee": ["This specialist profile is already linked to an account."]})
        if attrs["role"] == Membership.Role.SPECIALIST and not attrs.get("employee"):
            raise serializers.ValidationError({"employee": ["Link the specialist account to a specialist profile."]})
        email = attrs["email"].strip().lower()
        attrs["email"] = email
        existing = User.objects.filter(email=email).first()
        if existing is None:
            if not attrs.get("password"):
                raise serializers.ValidationError({"password": ["Set an initial password for the new account."]})
            validate_password(attrs["password"])
        return attrs


class SetMemberPasswordSerializer(serializers.Serializer):
    new_password = serializers.CharField(trim_whitespace=False, max_length=256)

    def validate_new_password(self, value):
        validate_password(value)
        return value
