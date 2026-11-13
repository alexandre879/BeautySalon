"""Create a new salon with sensible, fully editable defaults."""

from __future__ import annotations

from datetime import time

from django.db import transaction

from apps.accounts.models import Membership, User
from apps.cms.models import NavigationItem, WebsiteSection
from apps.notifications.models import NotificationSettings

from .models import BusinessHours, Domain, Plan, SalonSettings, Tenant

DEFAULT_SECTIONS = [
    ("hero", {"title": {"en": "Beauty, crafted with *care*", "ka": "სილამაზე, შექმნილი *ზრუნვით*", "ru": "Красота, созданная с *заботой*"},
              "primary_button_label": {"en": "Book an appointment", "ka": "ჩაწერა ვიზიტზე", "ru": "Записаться"},
              "primary_button_link": "/book",
              "secondary_button_label": {"en": "Our services", "ka": "ჩვენი სერვისები", "ru": "Наши услуги"},
              "secondary_button_link": "/services"}),
    ("about", {"eyebrow": {"en": "About us", "ka": "ჩვენ შესახებ", "ru": "О нас"},
               "title": {"en": "A place to *slow down*", "ka": "ადგილი, სადაც *დრო ნელდება*", "ru": "Место, где *замедляется время*"}}),
    ("featured_services", {"eyebrow": {"en": "Services", "ka": "სერვისები", "ru": "Услуги"},
                           "title": {"en": "Signature *treatments*", "ka": "ჩვენი *გამორჩეული* სერვისები", "ru": "Фирменные *процедуры*"},
                           "primary_button_label": {"en": "View all services", "ka": "ყველა სერვისი", "ru": "Все услуги"},
                           "primary_button_link": "/services"}),
    ("specialists", {"eyebrow": {"en": "Our team", "ka": "ჩვენი გუნდი", "ru": "Наша команда"},
                     "title": {"en": "Meet the *specialists*", "ka": "გაიცანით *სპეციალისტები*", "ru": "Познакомьтесь с *мастерами*"}}),
    ("gallery", {"eyebrow": {"en": "Portfolio", "ka": "პორტფოლიო", "ru": "Портфолио"},
                 "title": {"en": "Recent *work*", "ka": "ბოლო *ნამუშევრები*", "ru": "Последние *работы*"},
                 "primary_button_label": {"en": "Open gallery", "ka": "გალერეა", "ru": "Галерея"},
                 "primary_button_link": "/gallery"}),
    ("offers", {"eyebrow": {"en": "Offers", "ka": "შეთავაზებები", "ru": "Акции"},
                "title": {"en": "Special *offers*", "ka": "სპეციალური *შეთავაზებები*", "ru": "Специальные *предложения*"}}),
    ("testimonials", {"eyebrow": {"en": "Reviews", "ka": "შეფასებები", "ru": "Отзывы"},
                      "title": {"en": "Kind words from our guests", "ka": "ჩვენი სტუმრების შეფასებები", "ru": "Отзывы наших гостей"}}),
    ("booking_cta", {"title": {"en": "Ready for your *moment*?", "ka": "მზად ხართ თქვენი *დროისთვის*?", "ru": "Готовы к своему *моменту*?"},
                     "primary_button_label": {"en": "Book online", "ka": "ონლაინ ჯავშანი", "ru": "Записаться онлайн"},
                     "primary_button_link": "/book", "background": "dark"}),
    ("faq", {"eyebrow": {"en": "FAQ", "ka": "კითხვები", "ru": "Вопросы"},
             "title": {"en": "Good to *know*", "ka": "კარგია *იცოდეთ*", "ru": "Полезно *знать*"}}),
    ("contact", {"eyebrow": {"en": "Visit us", "ka": "გვეწვიეთ", "ru": "Приходите к нам"},
                 "title": {"en": "Find *us*", "ka": "როგორ *მოგვაგნოთ*", "ru": "Как нас *найти*"}}),
]

DEFAULT_NAV = [
    ({"en": "Services", "ka": "სერვისები", "ru": "Услуги"}, "/services"),
    ({"en": "Specialists", "ka": "სპეციალისტები", "ru": "Мастера"}, "/specialists"),
    ({"en": "Gallery", "ka": "გალერეა", "ru": "Галерея"}, "/gallery"),
    ({"en": "Offers", "ka": "შეთავაზებები", "ru": "Акции"}, "/offers"),
    ({"en": "Contact", "ka": "კონტაქტი", "ru": "Контакты"}, "/contact"),
]


@transaction.atomic
def create_tenant(*, name: str, slug: str, owner_email: str | None = None, owner_password: str | None = None,
                  owner_name: str = "", plan: Plan | None = None, default_language: str = "ka",
                  languages: list[str] | None = None, timezone: str = "Asia/Tbilisi", currency: str = "GEL",
                  is_demo: bool = False, status: str = Tenant.Status.TRIAL, domains: list[str] | None = None,
                  with_defaults: bool = True) -> Tenant:
    tenant = Tenant.objects.create(name=name, slug=slug, plan=plan, is_demo=is_demo, status=status,
                                   contact_email=owner_email or "")
    SalonSettings.objects.create(
        tenant=tenant, display_name={default_language: name, "en": name}, timezone=timezone, currency=currency,
        default_language=default_language, enabled_languages=languages or ["ka", "en", "ru"],
        email=owner_email or "",
    )
    NotificationSettings.objects.create(tenant=tenant, owner_alert_emails=owner_email or "")
    for weekday in range(7):
        BusinessHours.objects.create(tenant=tenant, weekday=weekday, opens_at=time(10), closes_at=time(20),
                                     is_closed=weekday == 6)
    for index, host in enumerate(domains or []):
        Domain.objects.create(tenant=tenant, domain=host, is_primary=index == 0, is_verified=True)
    if with_defaults:
        for order, (kind, fields) in enumerate(DEFAULT_SECTIONS):
            WebsiteSection.objects.create(tenant=tenant, kind=kind, order=order, **fields)
        for order, (label, link) in enumerate(DEFAULT_NAV):
            NavigationItem.objects.create(tenant=tenant, label=label, link=link, order=order)
    if owner_email:
        user = User.objects.filter(email=owner_email.lower()).first()
        if user is None:
            user = User.objects.create_user(email=owner_email, password=owner_password, full_name=owner_name,
                                            preferred_language=default_language)
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.OWNER)
    return tenant
