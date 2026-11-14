"""Builds the demonstration salons. Only ever touches tenants flagged is_demo."""

from __future__ import annotations

import random
from datetime import datetime, time, timedelta
from decimal import Decimal
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.utils import timezone
from PIL import Image

from apps.accounts.models import Membership, User
from apps.booking import services as booking
from apps.booking.availability import AvailabilityEngine
from apps.booking.models import Appointment, Customer, Payment
from apps.catalog.models import Offer, Service, ServiceCategory
from apps.cms.models import (
    FAQItem, GalleryCategory, GalleryImage, MediaAsset, PageSEO, PromoBanner, SectionItem, Testimonial, WebsiteSection,
)
from apps.core.images import process_upload
from apps.notifications.models import Notification, NotificationSettings
from apps.staff.models import BreakTime, Employee, EmployeeService, WorkingHours
from apps.tenants.models import BusinessHours, Holiday, Plan, Tenant
from apps.tenants.provisioning import create_tenant

from .content import LUMIERE, STUDIO7, t

ASSETS = Path(__file__).resolve().parent / "assets"
FIRST_NAMES = ["Nino", "Mariam", "Ana", "Salome", "Tamar", "Natia", "Elene", "Maia", "Lika", "Ketevan", "Nana", "Sopho",
               "Teona", "Ekaterine", "Mariami", "Nutsa", "Tako", "Gvantsa", "Diana", "Irina", "Olga", "Anna", "Sofia",
               "Elena", "Victoria", "Giorgi", "Levan", "David", "Luka", "Irakli"]
LAST_NAMES = ["Beridze", "Kapanadze", "Gelashvili", "Lomidze", "Tsereteli", "Abashidze", "Japaridze", "Maisuradze",
              "Kvaratskhelia", "Chkheidze", "Gogoladze", "Mchedlishvili", "Tsiklauri", "Javakhishvili", "Kiknadze",
              "Ivanova", "Petrova", "Smirnova", "Meladze", "Khutsishvili", "Dolidze", "Bakradze", "Nozadze"]

DEMO_TENANTS = (LUMIERE, STUDIO7)


def purge_tenant(tenant: Tenant) -> None:
    """Delete a tenant and all its data (appointments first: they PROTECT their relations)."""
    with transaction.atomic():
        for asset in MediaAsset.objects.filter(tenant=tenant):
            asset.delete_files()
        Notification.objects.filter(tenant=tenant).delete()
        Payment.objects.filter(tenant=tenant).delete()
        Appointment.objects.filter(tenant=tenant).delete()
        users = list(User.objects.filter(memberships__tenant=tenant))
        tenant.delete()
        for user in users:
            if not user.is_superuser and not user.memberships.exists():
                user.delete()


class Seeder:
    def __init__(self, stdout, password: str, seed: int = 7):
        self.out = stdout
        self.password = password
        self.rng = random.Random(seed)
        self.assets: dict[str, MediaAsset] = {}

    def log(self, msg):
        self.out.write(msg)

    # ----------------------------------------------------------------- media
    def image(self, tenant, name, crop=None, alt=None) -> MediaAsset | None:
        if not name:
            return None
        key = f"{name}:{crop}"
        if key in self.assets:
            return self.assets[key]
        path = ASSETS / f"{name}.jpg"
        if crop:
            img = Image.open(path)
            w, h = img.size
            img = img.crop((int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h)))
            from io import BytesIO

            buf = BytesIO()
            img.convert("RGB").save(buf, "JPEG", quality=90)
            data = buf.getvalue()
        else:
            data = path.read_bytes()
        upload = SimpleUploadedFile(f"{name}.jpg", data, content_type="image/jpeg")
        processed = process_upload(upload)
        asset = MediaAsset(tenant=tenant, original_name=f"{name}.jpg", width=processed.width, height=processed.height,
                           dominant_color=processed.dominant_color, size_bytes=processed.size_bytes, alt=alt or {},
                           folder="demo")
        asset.file.save(processed.master.name, processed.master, save=False)
        for k, content in processed.variants.items():
            getattr(asset, f"file_{k}").save(content.name, content, save=False)
        if processed.jpg is not None:
            asset.file_jpg.save(processed.jpg.name, processed.jpg, save=False)
        asset.save()
        self.assets[key] = asset
        return asset

    # ------------------------------------------------------------- building
    def build(self, spec: dict, plan: Plan, owner_email: str, extra_users: list[tuple[str, str, str, str | None]]) -> Tenant:
        self.assets = {}
        s = spec["settings"]
        tenant = create_tenant(
            name=spec["name"], slug=spec["slug"], owner_email=owner_email, owner_password=self.password,
            owner_name=spec.get("owner_name", f"{spec['name']} Owner"), plan=plan, default_language=s["default_language"],
            languages=s["enabled_languages"], is_demo=True, status=Tenant.Status.ACTIVE,
        )
        tenant.subscription_status = Tenant.SubscriptionStatus.ACTIVE
        tenant.save(update_fields=["subscription_status"])
        st = tenant.settings
        for key, value in s.items():
            setattr(st, key, value)
        st.logo = None
        hero_name = "hero-portrait" if spec is LUMIERE else "nail-polish-violet"
        st.og_image = self.image(tenant, hero_name)
        st.save()

        ns = NotificationSettings.objects.get(tenant=tenant)
        ns.owner_alert_emails = owner_email
        ns.save()

        for weekday, hours in spec["hours"].items():
            BusinessHours.objects.filter(tenant=tenant, weekday=weekday).update(
                opens_at=time.fromisoformat(hours[0]) if hours else None,
                closes_at=time.fromisoformat(hours[1]) if hours else None, is_closed=hours is None)

        year = timezone.now().year
        for month, day, name in [(1, 1, "New Year"), (1, 2, "New Year (day 2)"), (1, 7, "Orthodox Christmas"),
                                 (5, 26, "Independence Day")]:
            Holiday.objects.create(tenant=tenant, date=datetime(year, month, day).date(), name=name, is_recurring=True)

        categories = {}
        for order, (key, name, desc, img) in enumerate(spec["categories"]):
            categories[key] = ServiceCategory.objects.create(tenant=tenant, slug=key, name=name, description=desc,
                                                             image=self.image(tenant, img), order=order)
        services = {}
        for order, (key, cat, name, short, minutes, price, promo, is_from, img, featured, buffer) in enumerate(spec["services"]):
            services[key] = Service.objects.create(
                tenant=tenant, category=categories[cat], slug=key, name=name, short_description=short,
                description=short, duration_minutes=minutes, price=Decimal(price),
                promo_price=Decimal(promo) if promo else None, price_is_from=is_from,
                image=self.image(tenant, img), is_featured=featured, buffer_after_minutes=buffer, order=order,
            )
        employees = {}
        for order, (key, name, title, bio, specs, years, photo, crop, color, svc_keys, schedule, breaks) in enumerate(spec["employees"]):
            emp = Employee.objects.create(
                tenant=tenant, slug=key, name=name, title=title, bio=bio, specializations=specs,
                years_experience=years, photo=self.image(tenant, photo, crop=crop, alt=name) if photo else None,
                color=color, order=order,
            )
            for sk in svc_keys:
                EmployeeService.objects.create(employee=emp, service=services[sk])
            for weekday, windows in schedule.items():
                for start, end in windows:
                    WorkingHours.objects.create(employee=emp, weekday=weekday, start_time=time.fromisoformat(start),
                                                end_time=time.fromisoformat(end))
            for weekday, start, end in breaks:
                BreakTime.objects.create(employee=emp, weekday=weekday, start_time=time.fromisoformat(start),
                                         end_time=time.fromisoformat(end), label="Break")
            employees[key] = emp

        for email, full_name, role, emp_key in extra_users:
            user = User.objects.filter(email=email).first() or User.objects.create_user(
                email=email, password=self.password, full_name=full_name, preferred_language=s["default_language"])
            Membership.objects.create(user=user, tenant=tenant, role=role, employee=employees.get(emp_key))

        gcats = {}
        for order, (key, name) in enumerate(spec["gallery_categories"]):
            gcats[key] = GalleryCategory.objects.create(tenant=tenant, slug=key, name=name, order=order)
        for order, (img, cat, caption, before, featured, svc, emp) in enumerate(spec["gallery"]):
            GalleryImage.objects.create(
                tenant=tenant, image=self.image(tenant, img, alt=caption), before_image=self.image(tenant, before),
                category=gcats[cat], caption=caption, is_featured=featured, order=order,
                service=services.get(svc), employee=employees.get(emp),
            )
        for order, (author, detail, rating, source, text) in enumerate(spec["testimonials"]):
            Testimonial.objects.create(tenant=tenant, author_name=author, author_detail=detail, rating=rating,
                                       source=source, text=text, order=order)
        for order, (q, a) in enumerate(spec["faq"]):
            FAQItem.objects.create(tenant=tenant, question=q, answer=a, order=order)
        today = timezone.now().date()
        for order, (key, title, desc, badge, img, dtype, value, svc_keys, days) in enumerate(spec["offers"]):
            offer = Offer.objects.create(
                tenant=tenant, title=title, description=desc, badge=badge, image=self.image(tenant, img),
                discount_type=dtype, discount_value=Decimal(value), starts_on=today - timedelta(days=10),
                ends_on=today + timedelta(days=days) if days else None, order=order,
            )
            offer.services.set([services[k] for k in svc_keys])

        self.customize_sections(tenant, spec)
        self.log(f"  · {tenant.name}: {len(services)} services, {len(employees)} specialists")
        return tenant

    def customize_sections(self, tenant, spec):
        sections = {s.kind: s for s in WebsiteSection.objects.filter(tenant=tenant)}
        if spec is LUMIERE:
            hero = sections["hero"]
            hero.eyebrow = t("Beauty atelier · Tbilisi", "სილამაზის ატელიე · თბილისი", "Ателье красоты · Тбилиси")
            hero.title = t("Quiet luxury for your *hair, skin* and nails",
                           "მშვიდი *ფუფუნება* თქვენი თმის, კანისა და ფრჩხილებისთვის",
                           "Тихая *роскошь* для ваших волос, кожи и ногтей")
            hero.subtitle = t("Unhurried appointments with specialists who listen. Book online in under a minute.",
                              "აუჩქარებელი ვიზიტები სპეციალისტებთან, რომლებიც გისმენენ. დაჯავშნეთ ონლაინ ერთ წუთში.",
                              "Неспешные визиты к мастерам, которые вас слышат. Онлайн-запись меньше чем за минуту.")
            hero.image = self.image(tenant, "makeup-glam")
            hero.image_secondary = self.image(tenant, "interior-reception")
            hero.save()
            for order, word in enumerate(spec["hero_items"]):
                SectionItem.objects.create(tenant=tenant, section=hero, title=word, order=order)
            about = sections["about"]
            about.title = t("An atelier where *time slows down*",
                            "ატელიე, სადაც *დრო ნელდება*",
                            "Ателье, где *время замедляется*")
            about.body = t(
                "Lumière was created for people who want beautiful, lasting results without the rush. Every visit starts with a conversation: we look at your hair, skin and lifestyle, and suggest only what will truly work for you.\n\nOur specialists train every season and work exclusively with professional, cruelty-free products.",
                "Lumière შეიქმნა მათთვის, ვისაც სურს ლამაზი და ხანგრძლივი შედეგი აჩქარების გარეშე. ყოველი ვიზიტი საუბრით იწყება: ვაფასებთ თქვენს თმას, კანს და ცხოვრების რიტმს და გთავაზობთ მხოლოდ იმას, რაც ნამდვილად მოგიხდებათ.\n\nჩვენი სპეციალისტები ყოველ სეზონზე გადიან ტრენინგს და მუშაობენ მხოლოდ პროფესიული პროდუქციით.",
                "Lumière создан для тех, кто хочет красивого и стойкого результата без спешки. Каждый визит начинается с разговора: мы оцениваем волосы, кожу и ваш ритм жизни и предлагаем только то, что действительно подойдёт.\n\nНаши мастера проходят обучение каждый сезон и работают только с профессиональной косметикой.",
            )
            about.image = self.image(tenant, "interior-reception")
            about.image_secondary = self.image(tenant, "candles")
            about.background = "muted"
            about.save()
            for order, (value, text) in enumerate(spec["about_items"]):
                SectionItem.objects.create(tenant=tenant, section=about, value=value, title=text, order=order)
            features = WebsiteSection.objects.create(
                tenant=tenant, kind="features", order=sections["testimonials"].order, anchor="why-us",
                eyebrow=t("Why Lumière", "რატომ Lumière", "Почему Lumière"),
                title=t("Details make *the difference*", "დეტალები ქმნის *განსხვავებას*", "Разница — *в деталях*"),
            )
            for order, (icon, title, text) in enumerate(spec["feature_items"]):
                SectionItem.objects.create(tenant=tenant, section=features, icon=icon, title=title, text=text, order=order)
            WebsiteSection.objects.filter(tenant=tenant, kind__in=["testimonials", "booking_cta", "faq", "contact"]).update(
                order=models_F_plus_one())
            cta = sections["booking_cta"]
            cta.subtitle = t("Choose a service, a specialist and a time that suits you — confirmation arrives instantly.",
                             "აირჩიეთ სერვისი, სპეციალისტი და თქვენთვის სასურველი დრო — დადასტურება მყისიერად მოვა.",
                             "Выберите услугу, мастера и удобное время — подтверждение придёт сразу.")
            cta.title = t("Your *moment* is waiting", "თქვენი *დრო* გელით", "Ваш *момент* ждёт")
            cta.image = self.image(tenant, "spa-towels")
            cta.save()
            PromoBanner.objects.create(
                tenant=tenant, text=t("Autumn glow: 20% off facials this month", "შემოდგომის ბზინვარება: -20% სახის მოვლაზე",
                                      "Осеннее сияние: -20% на уход за лицом"),
                link_label=t("See offers", "შეთავაზებები", "Акции"), link="/offers", style="dark",
            )
        else:
            hero = sections["hero"]
            hero.eyebrow = t("Saburtalo · Open daily 9–21", "საბურთალო · ყოველდღე 9–21", "Сабуртало · Ежедневно 9–21")
            hero.title = t("Nails & brows, *without the wait*", "ფრჩხილები და წარბები — *ლოდინის გარეშე*", "Ногти и брови — *без ожидания*")
            hero.subtitle = t("Express manicures, bold colour and brow lamination. Instant online confirmation.",
                              "ექსპრეს მანიკური, თამამი ფერები და წარბების ლამინირება. მყისიერი ონლაინ დადასტურება.",
                              "Экспресс-маникюр, смелые цвета и ламинирование бровей. Мгновенное онлайн-подтверждение.")
            hero.image = self.image(tenant, "nail-polish-violet")
            hero.save()
            WebsiteSection.objects.filter(tenant=tenant, kind__in=["about", "faq"]).delete()
        PageSEO.objects.create(tenant=tenant, page="home", title=tenant.settings.meta_title,
                               description=tenant.settings.meta_description)

    # --------------------------------------------------------- appointments
    def customers(self, tenant, count) -> list[Customer]:
        created = []
        used = set()
        for _ in range(count):
            first, last = self.rng.choice(FIRST_NAMES), self.rng.choice(LAST_NAMES)
            phone = "+9955" + "".join(str(self.rng.randint(0, 9)) for _ in range(8))
            if phone[-9:] in used:
                continue
            used.add(phone[-9:])
            email = f"{first}.{last}{self.rng.randint(1, 99)}@example.com".lower() if self.rng.random() < 0.6 else ""
            created.append(Customer.objects.create(
                tenant=tenant, full_name=f"{first} {last}", phone=phone, email=email,
                preferred_language=self.rng.choice(["ka", "ka", "ka", "en", "ru"]), is_demo=True,
                marketing_consent=self.rng.random() < 0.4,
            ))
        return created

    def appointments(self, tenant, customers, past_days=75, future_days=21, density=1.0):
        engine = AvailabilityEngine(tenant, public=False)
        now = timezone.now()
        today = engine.today()
        weights = [self.rng.paretovariate(1.4) for _ in customers]
        employees = list(Employee.objects.filter(tenant=tenant).prefetch_related("services"))
        total = 0
        for offset in range(-past_days, future_days + 1):
            day = today + timedelta(days=offset)
            future = offset > 0
            for emp in employees:
                services = list(emp.services.all())
                if not services:
                    continue
                target = round(self.rng.randint(2, 6) * density * (0.55 if future else 1))
                for _ in range(target):
                    service = self.rng.choice(services)
                    slots = engine.slots_for_day(service, day, emp.pk)
                    if not slots:
                        break
                    slot = self.rng.choice(slots)
                    customer = self.rng.choices(customers, weights=weights, k=1)[0]
                    is_past = slot.start < now
                    roll = self.rng.random()
                    if is_past:
                        status = "completed" if roll < 0.87 else ("cancelled" if roll < 0.95 else "no_show")
                    else:
                        status = "confirmed" if roll < 0.7 else ("pending" if roll < 0.95 else "cancelled")
                    source = self.rng.choices(["online", "admin", "phone", "walk_in"], weights=[60, 15, 20, 5])[0]
                    try:
                        appt, _token = booking.create_booking(
                            tenant=tenant, service=service, employee=emp, start=slot.start, customer_obj=customer,
                            source=source, public=False, notify=False,
                            status="cancelled" if status == "cancelled" else ("pending" if status == "pending" else "confirmed"),
                            is_demo=True, language=customer.preferred_language,
                        )
                    except Exception:  # noqa: BLE001 - slot raced/filled; skip
                        continue
                    created_at = min(now, slot.start - timedelta(days=self.rng.randint(0, 14), hours=self.rng.randint(1, 10)))
                    updates = {"created_at": created_at}
                    if status in ("completed", "no_show"):
                        updates["status"] = status
                        if status == "completed":
                            updates["completed_at"] = appt.end_at
                    if status == "cancelled":
                        updates.update(cancelled_at=created_at + timedelta(hours=self.rng.randint(1, 48)),
                                       cancelled_by=self.rng.choice(["customer", "staff"]))
                    Appointment.objects.filter(pk=appt.pk).update(**updates)
                    if status == "completed":
                        tip = Decimal(self.rng.choice([0, 0, 0, 5, 10, 15, 20]))
                        Payment.objects.create(
                            tenant=tenant, appointment=appt, customer=customer, amount=appt.price, tip_amount=tip,
                            currency=appt.currency, method=self.rng.choice(["card", "card", "cash", "cash", "bank_transfer"]),
                            paid_at=appt.end_at, is_demo=True,
                        )
                    total += 1
        # Customers "joined" when they first booked.
        for customer in customers:
            first = Appointment.objects.filter(customer=customer).order_by("created_at").first()
            if first:
                Customer.objects.filter(pk=customer.pk).update(created_at=first.created_at)
        return total


def models_F_plus_one():
    from django.db.models import F

    return F("order") + 1


def seed_demo(stdout, *, password: str, reset: bool, superadmin_email=None, superadmin_password=None,
              only: str | None = None) -> None:
    plans = {}
    for order, (code, name, price, emps, accounts) in enumerate([
        ("starter", "Starter", 49, 3, 4), ("professional", "Professional", 99, 12, 15), ("enterprise", "Enterprise", 199, None, None),
    ]):
        plans[code], _ = Plan.objects.update_or_create(code=code, defaults={
            "name": name, "monthly_price": Decimal(price), "currency": "GEL", "max_employees": emps,
            "max_staff_accounts": accounts, "sort_order": order})

    for spec in DEMO_TENANTS:
        if only and spec["slug"] != only:
            continue
        existing = Tenant.objects.filter(slug=spec["slug"]).first()
        if existing is not None:
            if not existing.is_demo:
                raise RuntimeError(f"Tenant '{spec['slug']}' exists and is NOT a demo tenant — refusing to modify it.")
            if not reset:
                stdout.write(f"  · {existing.name} already exists (use --reset to rebuild)")
                continue
            purge_tenant(existing)

        seeder = Seeder(stdout, password)
        with transaction.atomic():
            if spec is LUMIERE:
                tenant = seeder.build(spec, plans["professional"], "owner@lumiere.example", [
                    ("manager@lumiere.example", "Lika Meladze", Membership.Role.MANAGER, None),
                    ("nino@lumiere.example", "Nino Beridze", Membership.Role.SPECIALIST, "nino"),
                ])
                customers = seeder.customers(tenant, 70)
                n = seeder.appointments(tenant, customers, past_days=75, future_days=21, density=1.0)
            else:
                tenant = seeder.build(spec, plans["starter"], "owner@studio7.example", [])
                customers = seeder.customers(tenant, 30)
                n = seeder.appointments(tenant, customers, past_days=45, future_days=14, density=0.8)
            stdout.write(f"  · {tenant.name}: {len(customers)} customers, {n} appointments")

    if superadmin_email:
        user = User.objects.filter(email=superadmin_email.lower()).first()
        if user is None:
            User.objects.create_superuser(email=superadmin_email, password=superadmin_password, full_name="Platform Admin")
            stdout.write(f"  · Superadmin {superadmin_email} created")
        else:
            stdout.write(f"  · Superadmin {superadmin_email} already exists (password unchanged)")
