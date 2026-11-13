from django.db import transaction
from django.db.models import Q
from rest_framework import serializers, status
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.audit import log_action
from apps.core.images import ImageRejected, process_upload
from apps.core.viewsets import TenantModelViewSet

from .models import (
    FAQItem, GalleryCategory, GalleryImage, MediaAsset, NavigationItem, PageSEO, PromoBanner, Testimonial,
    WebsiteSection,
)
from .serializers import (
    FAQItemSerializer, GalleryCategorySerializer, GalleryImageSerializer, MediaAssetSerializer,
    MediaAssetUpdateSerializer, NavigationItemSerializer, PageSEOSerializer, PromoBannerSerializer,
    TestimonialSerializer, WebsiteSectionSerializer,
)

CMS_PERMS = {"*": "cms.manage"}


class ReorderMixin:
    """POST {"ids": [...]} to persist a drag-and-drop order."""

    @action(detail=False, methods=["post"])
    def reorder(self, request):
        ids = request.data.get("ids")
        if not isinstance(ids, list):
            raise serializers.ValidationError({"ids": ["Provide the ordered list of ids."]})
        qs = self.get_queryset()
        objects = {str(o.pk): o for o in qs.filter(pk__in=ids)}
        with transaction.atomic():
            for index, pk in enumerate(ids):
                obj = objects.get(str(pk))
                if obj is not None and obj.order != index:
                    obj.order = index
                    obj.save(update_fields=["order", "updated_at"])
        self._after_change()
        return Response({"ok": True})


class MediaAssetViewSet(TenantModelViewSet):
    queryset = MediaAsset.objects.all()
    required_permissions = {"*": ("media.manage", "cms.manage")}
    bump_content_version = True

    def get_serializer_class(self):
        return MediaAssetSerializer if self.action == "create" else MediaAssetUpdateSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        folder = self.request.query_params.get("folder")
        if folder:
            qs = qs.filter(folder=folder)
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(original_name__icontains=search))
        return qs

    def create(self, request, *args, **kwargs):
        upload = request.FILES.get("file")
        if upload is None:
            raise serializers.ValidationError({"file": ["Choose an image to upload."]})
        try:
            processed = process_upload(upload)
        except ImageRejected as exc:
            raise serializers.ValidationError({"file": [str(exc)]}) from exc
        serializer = MediaAssetUpdateSerializer(data=request.data, context=self.get_serializer_context(), partial=True)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            asset = MediaAsset(
                tenant=self.tenant, original_name=(upload.name or "")[:255], width=processed.width,
                height=processed.height, dominant_color=processed.dominant_color, size_bytes=processed.size_bytes,
                alt=serializer.validated_data.get("alt", {}), folder=serializer.validated_data.get("folder", ""),
                uploaded_by=request.user,
            )
            asset.file.save(processed.master.name, processed.master, save=False)
            for key, content in processed.variants.items():
                getattr(asset, f"file_{key}").save(content.name, content, save=False)
            if processed.jpg is not None:
                asset.file_jpg.save(processed.jpg.name, processed.jpg, save=False)
            asset.save()
            log_action(request, "create", asset, tenant=self.tenant, summary=f"Uploaded {asset.original_name}")
        return Response(MediaAssetUpdateSerializer(asset, context=self.get_serializer_context()).data,
                        status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        instance.delete_files()
        super().perform_destroy(instance)


class WebsiteSectionViewSet(ReorderMixin, TenantModelViewSet):
    queryset = WebsiteSection.objects.prefetch_related("items").select_related("image", "image_secondary")
    serializer_class = WebsiteSectionSerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True


class GalleryCategoryViewSet(ReorderMixin, TenantModelViewSet):
    queryset = GalleryCategory.objects.all()
    serializer_class = GalleryCategorySerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True


class GalleryImageViewSet(ReorderMixin, TenantModelViewSet):
    queryset = GalleryImage.objects.select_related("image", "before_image")
    serializer_class = GalleryImageSerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True

    def get_queryset(self):
        qs = super().get_queryset()
        category = self.request.query_params.get("category")
        if category:
            qs = qs.filter(category_id=category)
        return qs


class TestimonialViewSet(ReorderMixin, TenantModelViewSet):
    queryset = Testimonial.objects.select_related("photo")
    serializer_class = TestimonialSerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True


class FAQItemViewSet(ReorderMixin, TenantModelViewSet):
    queryset = FAQItem.objects.all()
    serializer_class = FAQItemSerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True


class NavigationItemViewSet(ReorderMixin, TenantModelViewSet):
    queryset = NavigationItem.objects.all()
    serializer_class = NavigationItemSerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True


class PromoBannerViewSet(TenantModelViewSet):
    queryset = PromoBanner.objects.all()
    serializer_class = PromoBannerSerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True


class PageSEOViewSet(TenantModelViewSet):
    queryset = PageSEO.objects.select_related("og_image")
    serializer_class = PageSEOSerializer
    required_permissions = CMS_PERMS
    pagination_class = None
    bump_content_version = True
