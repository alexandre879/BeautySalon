"""Public website content API. Everything a salon website renders comes from here."""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db.models import Avg, Count, Q
from django.http import Http404
from django.utils import timezone
from rest_framework.response import Response

from apps.booking.availability import employee_schedule_summary
from apps.catalog.models import Offer, Service, ServiceCategory, quote_price, running_offers_q
from apps.core.public import PublicAPIView
from apps.core.serializers import asset_payload
from apps.staff.models import Employee, EmployeeService
from apps.tenants.models import BusinessHours

from .models import FAQItem, GalleryCategory, GalleryImage, NavigationItem, PageSEO, PromoBanner, Testimonial, WebsiteSection


class PublicPayloadMixin:
    """Builders for public representations, resolved to one language."""

    def img(self, asset):
        return asset_payload(asset, self.lang, self.fallbacks)

    def local_today(self):
        return timezone.now().astimezone(ZoneInfo(self.salon.timezone)).date()

    # --------------------------------------------------------------- services
    def _offers_by_service(self, service_ids):
        result = defaultdict(list)
        offers = Offer.objects.filter(running_offers_q(self.local_today()), tenant=self.tenant).prefetch_related("services")
        for offer in offers:
            for s in offer.services.all():
                if s.pk in service_ids:
                    result[s.pk].append(offer)
        return result

    def _links_by_service(self, service_ids):
        links = defaultdict(list)
        for link in EmployeeService.objects.filter(
            service_id__in=service_ids, employee__is_active=True, employee__tenant=self.tenant
        ).select_related("employee"):
            links[link.service_id].append(link)
        return links

    def services_payload(self, services):
        services = list(services)
        ids = {s.pk for s in services}
        offers = self._offers_by_service(ids)
        links = self._links_by_service(ids)
        today = self.local_today()
        show_prices = self.salon.show_prices
        out = []
        for s in services:
            quote = quote_price(s, today, offers=offers.get(s.pk, []))
            service_links = links.get(s.pk, [])
            overrides = [link.price_override for link in service_links if link.price_override is not None]
            varies = any(o != s.price for o in overrides)
            min_price = min([quote.final] + [Decimal(o) for o in overrides]) if overrides else quote.final
            bookable_emps = [link.employee_id for link in service_links if link.employee.is_bookable_online]
            offer = quote.offer
            out.append({
                "id": s.pk,
                "slug": s.slug,
                "name": self.tr(s.name),
                "short_description": self.tr(s.short_description),
                "description": self.tr(s.description),
                "duration_minutes": s.duration_minutes,
                "price": str(quote.original) if show_prices else None,
                "final_price": str(min_price if varies else quote.final) if show_prices else None,
                "discounted": quote.discounted and show_prices,
                "price_is_from": s.price_is_from or varies,
                "offer_badge": self.tr(offer.badge) if offer else "",
                "image": self.img(s.image),
                "category": s.category_id,
                "is_featured": s.is_featured,
                "employees": bookable_emps,
                "bookable": s.is_bookable_online and bool(bookable_emps) and self.salon.booking_enabled,
            })
        return out

    def active_services(self):
        return (Service.objects.filter(tenant=self.tenant, is_active=True)
                .filter(Q(category__isnull=True) | Q(category__is_active=True))
                .select_related("image").order_by("order", "id"))

    def categories_payload(self, with_counts=True):
        qs = ServiceCategory.objects.filter(tenant=self.tenant, is_active=True).select_related("image")
        if with_counts:
            qs = qs.annotate(n=Count("services", filter=Q(services__is_active=True)))
        return [
            {"id": c.pk, "slug": c.slug, "name": self.tr(c.name), "description": self.tr(c.description),
             "image": self.img(c.image), "services_count": getattr(c, "n", None)}
            for c in qs if not with_counts or c.n > 0
        ]

    # ------------------------------------------------------------ employees
    def employees_payload(self, employees, detail=False):
        out = []
        for e in employees:
            specs = [x.strip() for x in self.tr(e.specializations).split(",") if x.strip()]
            item = {
                "id": e.pk, "slug": e.slug, "name": self.tr(e.name), "title": self.tr(e.title),
                "bio": self.tr(e.bio), "specializations": specs, "years_experience": e.years_experience,
                "photo": self.img(e.photo), "instagram_url": e.instagram_url,
                "services": [s.pk for s in e.services.all() if s.is_active],
                "bookable": e.is_bookable_online and self.salon.booking_enabled,
            }
            if detail:
                item["schedule"] = employee_schedule_summary(e)
            out.append(item)
        return out

    def website_employees(self):
        return (Employee.objects.filter(tenant=self.tenant, is_active=True, show_on_website=True)
                .select_related("photo").prefetch_related("services").order_by("order", "id"))

    # --------------------------------------------------------- other content
    def gallery_payload(self, images):
        return [
            {"id": g.pk, "image": self.img(g.image), "before_image": self.img(g.before_image),
             "category": g.category_id, "caption": self.tr(g.caption), "service": g.service_id,
             "employee": g.employee_id, "is_featured": g.is_featured}
            for g in images
        ]

    def gallery_images(self):
        return (GalleryImage.objects.filter(tenant=self.tenant, is_published=True)
                .select_related("image", "before_image").order_by("order", "-created_at"))

    def offers_payload(self):
        today = self.local_today()
        offers = (Offer.objects.filter(running_offers_q(today), tenant=self.tenant)
                  .select_related("image").prefetch_related("services"))
        return [
            {"id": o.pk, "title": self.tr(o.title), "description": self.tr(o.description), "badge": self.tr(o.badge),
             "image": self.img(o.image), "discount_type": o.discount_type, "discount_value": str(o.discount_value),
             "ends_on": o.ends_on.isoformat() if o.ends_on else None,
             "services": [{"id": s.pk, "slug": s.slug, "name": self.tr(s.name)} for s in o.services.all() if s.is_active]}
            for o in offers
        ]

    def testimonials_payload(self, limit=None):
        qs = Testimonial.objects.filter(tenant=self.tenant, is_published=True).select_related("photo")
        if limit:
            qs = qs[:limit]
        return [
            {"id": t.pk, "author_name": t.author_name, "author_detail": self.tr(t.author_detail),
             "text": self.tr(t.text), "rating": t.rating, "photo": self.img(t.photo), "source": t.source}
            for t in qs if self.tr(t.text)
        ]

    def faq_payload(self):
        return [
            {"id": f.pk, "question": self.tr(f.question), "answer": self.tr(f.answer)}
            for f in FAQItem.objects.filter(tenant=self.tenant, is_published=True)
            if self.tr(f.question)
        ]


class SiteView(PublicPayloadMixin, PublicAPIView):
    """Global website configuration: branding, contact, navigation, SEO defaults."""

    def get(self, request):
        s = self.salon
        now = timezone.now()
        banner = (PromoBanner.objects.filter(tenant=self.tenant, is_active=True)
                  .filter(Q(starts_at__isnull=True) | Q(starts_at__lte=now))
                  .filter(Q(ends_at__isnull=True) | Q(ends_at__gt=now)).first())
        nav = {"header": [], "footer": []}
        for item in NavigationItem.objects.filter(tenant=self.tenant, is_visible=True):
            label = self.tr(item.label)
            if label:
                nav[item.location].append({"id": item.pk, "label": label, "link": item.link,
                                           "new_tab": item.open_in_new_tab})
        hours = []
        rows = {bh.weekday: bh for bh in BusinessHours.objects.filter(tenant=self.tenant)}
        for day in range(7):
            bh = rows.get(day)
            hours.append({
                "weekday": day,
                "opens_at": bh.opens_at.strftime("%H:%M") if bh and bh.opens_at and not bh.is_closed else None,
                "closes_at": bh.closes_at.strftime("%H:%M") if bh and bh.closes_at and not bh.is_closed else None,
                "is_closed": bh.is_closed if bh else True,
            })
        seo_pages = {
            p.page: {"title": self.tr(p.title), "description": self.tr(p.description), "og_image": self.img(p.og_image),
                     "noindex": p.noindex}
            for p in PageSEO.objects.filter(tenant=self.tenant).select_related("og_image")
        }
        has = {
            "gallery": GalleryImage.objects.filter(tenant=self.tenant, is_published=True).exists(),
            "offers": Offer.objects.filter(running_offers_q(self.local_today()), tenant=self.tenant).exists(),
            "specialists": Employee.objects.filter(tenant=self.tenant, is_active=True, show_on_website=True).exists(),
        }
        name = self.tr(s.display_name) or self.tenant.name
        ratings = Testimonial.objects.filter(tenant=self.tenant, is_published=True).aggregate(
            avg=Avg("rating"), count=Count("id"))
        return Response({
            "tenant": {"slug": self.tenant.slug, "name": self.tenant.name, "is_demo": self.tenant.is_demo},
            "language": self.lang,
            "languages": s.languages,
            "default_language": s.default_language,
            "content_version": self.tenant.content_version,
            "brand": {
                "name": name, "tagline": self.tr(s.tagline), "short_description": self.tr(s.short_description),
                "logo": self.img(s.logo), "logo_light": self.img(s.logo_light), "favicon": self.img(s.favicon),
                "colors": {"primary": s.color_primary, "accent": s.color_accent, "background": s.color_background,
                           "surface": s.color_surface, "text": s.color_text},
                "font_preset": s.font_preset, "hero_style": s.hero_style, "rounded": s.rounded_corners,
            },
            "contact": {
                "phone": s.phone, "phone_secondary": s.phone_secondary, "email": s.email, "whatsapp": s.whatsapp,
                "instagram": s.instagram_url, "facebook": s.facebook_url, "tiktok": s.tiktok_url,
                "telegram": s.telegram_url, "address": self.tr(s.address), "city": self.tr(s.city),
                "latitude": str(s.latitude) if s.latitude is not None else None,
                "longitude": str(s.longitude) if s.longitude is not None else None,
                "google_maps_url": s.google_maps_url,
            },
            "hours": hours,
            "booking": {
                "enabled": s.booking_enabled, "allow_any_specialist": s.allow_any_specialist,
                "require_email": s.require_customer_email, "show_prices": s.show_prices,
                "min_notice_minutes": s.min_booking_notice_minutes, "max_days_ahead": s.max_booking_days_ahead,
                "cancellation_notice_hours": s.cancellation_notice_hours,
                "cancellation_policy": self.tr(s.cancellation_policy), "note": self.tr(s.booking_note),
                "currency": s.currency, "timezone": s.timezone,
            },
            "navigation": nav,
            "banner": {"text": self.tr(banner.text), "link_label": self.tr(banner.link_label), "link": banner.link,
                       "style": banner.style} if banner and self.tr(banner.text) else None,
            "seo": {
                "title": self.tr(s.meta_title) or name, "description": self.tr(s.meta_description) or self.tr(s.short_description),
                "og_image": self.img(s.og_image), "pages": seo_pages,
            },
            "has": has,
            "stats": {
                "rating_avg": round(float(ratings["avg"]), 1) if ratings["avg"] else None,
                "rating_count": ratings["count"],
                "specialists": Employee.objects.filter(tenant=self.tenant, is_active=True, show_on_website=True).count(),
                "services": Service.objects.filter(tenant=self.tenant, is_active=True).count(),
            },
        })


class HomeView(PublicPayloadMixin, PublicAPIView):
    """Homepage sections in the owner's order, each with the data it needs."""

    def get(self, request):
        sections = (WebsiteSection.objects.filter(tenant=self.tenant, is_enabled=True)
                    .select_related("image", "image_secondary").prefetch_related("items"))
        out = []
        cache: dict = {}
        for sec in sections:
            limit = sec.items_limit
            data: dict = {}
            kind = sec.kind
            if kind == WebsiteSection.Kind.FEATURED_SERVICES:
                if "services" not in cache:
                    cache["services"] = self.services_payload(self.active_services())
                featured = [s for s in cache["services"] if s["is_featured"]] or cache["services"]
                data["services"] = featured[: limit or 6]
                data["categories"] = self.categories_payload()
            elif kind == WebsiteSection.Kind.CATEGORIES:
                data["categories"] = self.categories_payload()[: limit or 12]
            elif kind == WebsiteSection.Kind.SPECIALISTS:
                data["specialists"] = self.employees_payload(self.website_employees()[: limit or 8])
            elif kind == WebsiteSection.Kind.GALLERY:
                images = self.gallery_images().order_by("-is_featured", "order", "-created_at")[: limit or 9]
                data["images"] = self.gallery_payload(images)
            elif kind == WebsiteSection.Kind.OFFERS:
                data["offers"] = self.offers_payload()[: limit or 6]
            elif kind == WebsiteSection.Kind.TESTIMONIALS:
                data["testimonials"] = self.testimonials_payload(limit or 9)
            elif kind == WebsiteSection.Kind.FAQ:
                data["faq"] = self.faq_payload()[: limit or 20]

            # Skip sections whose content is empty so the page never shows blank blocks.
            list_keys = [k for k in data if isinstance(data[k], list) and k != "categories"]
            if list_keys and not any(data[k] for k in list_keys):
                continue
            if kind == WebsiteSection.Kind.CATEGORIES and not data.get("categories"):
                continue

            out.append({
                "id": sec.pk, "kind": kind, "anchor": sec.anchor or kind.replace("_", "-"),
                "background": sec.background, "eyebrow": self.tr(sec.eyebrow), "title": self.tr(sec.title),
                "subtitle": self.tr(sec.subtitle), "body": self.tr(sec.body),
                "primary_button": {"label": self.tr(sec.primary_button_label), "link": sec.primary_button_link}
                if self.tr(sec.primary_button_label) and sec.primary_button_link else None,
                "secondary_button": {"label": self.tr(sec.secondary_button_label), "link": sec.secondary_button_link}
                if self.tr(sec.secondary_button_label) and sec.secondary_button_link else None,
                "image": self.img(sec.image), "image_secondary": self.img(sec.image_secondary),
                "items": [{"id": i.pk, "value": i.value, "title": self.tr(i.title), "text": self.tr(i.text), "icon": i.icon}
                          for i in sec.items.all()],
                "data": data,
            })
        return Response({"sections": out})


class ServicesView(PublicPayloadMixin, PublicAPIView):
    def get(self, request):
        return Response({"categories": self.categories_payload(), "services": self.services_payload(self.active_services())})


class ServiceDetailView(PublicPayloadMixin, PublicAPIView):
    def get(self, request, slug):
        service = self.active_services().filter(slug=slug).first()
        if service is None:
            raise Http404
        payload = self.services_payload([service])[0]
        specialists = self.website_employees().filter(services=service)
        related = self.active_services().filter(category_id=service.category_id).exclude(pk=service.pk)[:3]
        category = service.category
        return Response({
            "service": payload,
            "category": {"id": category.pk, "slug": category.slug, "name": self.tr(category.name)} if category else None,
            "specialists": self.employees_payload(specialists),
            "related": self.services_payload(related),
            "gallery": self.gallery_payload(self.gallery_images().filter(service=service)[:6]),
        })


class SpecialistsView(PublicPayloadMixin, PublicAPIView):
    def get(self, request):
        return Response({"specialists": self.employees_payload(self.website_employees())})


class SpecialistDetailView(PublicPayloadMixin, PublicAPIView):
    def get(self, request, slug):
        employee = self.website_employees().prefetch_related("working_hours").filter(slug=slug).first()
        if employee is None:
            raise Http404
        services = self.active_services().filter(employee_links__employee=employee)
        return Response({
            "specialist": self.employees_payload([employee], detail=True)[0],
            "services": self.services_payload(services),
            "gallery": self.gallery_payload(self.gallery_images().filter(employee=employee)[:9]),
        })


class GalleryView(PublicPayloadMixin, PublicAPIView):
    def get(self, request):
        categories = [
            {"id": c.pk, "slug": c.slug, "name": self.tr(c.name)}
            for c in GalleryCategory.objects.filter(tenant=self.tenant)
            .annotate(n=Count("images", filter=Q(images__is_published=True))).filter(n__gt=0)
        ]
        return Response({"categories": categories, "images": self.gallery_payload(self.gallery_images()[:300])})


class OffersView(PublicPayloadMixin, PublicAPIView):
    def get(self, request):
        return Response({"offers": self.offers_payload()})


class FAQView(PublicPayloadMixin, PublicAPIView):
    def get(self, request):
        return Response({"faq": self.faq_payload(), "testimonials": self.testimonials_payload(12)})


class SitemapView(PublicPayloadMixin, PublicAPIView):
    def get(self, request):
        services = self.active_services().values("slug", "updated_at")
        specialists = self.website_employees().values("slug", "updated_at")
        noindex = list(PageSEO.objects.filter(tenant=self.tenant, noindex=True).values_list("page", flat=True))
        return Response({
            "languages": self.salon.languages,
            "default_language": self.salon.default_language,
            "updated_at": self.salon.updated_at.isoformat(),
            "noindex_pages": noindex,
            "services": [{"slug": s["slug"], "updated_at": s["updated_at"].isoformat()} for s in services],
            "specialists": [{"slug": e["slug"], "updated_at": e["updated_at"].isoformat()} for e in specialists],
            "has_gallery": self.gallery_images().exists(),
        })
