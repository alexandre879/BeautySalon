"""Localised notification texts (Georgian, English, Russian)."""

from __future__ import annotations

TEXTS: dict[str, dict[str, dict[str, str]]] = {
    "booking_received": {
        "en": {
            "subject": "We received your booking request — {salon}",
            "intro": "Thank you, {name}! We have received your booking request. The salon will confirm it shortly.",
        },
        "ka": {
            "subject": "თქვენი ჯავშნის მოთხოვნა მიღებულია — {salon}",
            "intro": "გმადლობთ, {name}! თქვენი ჯავშნის მოთხოვნა მიღებულია. სალონი მალე დაგიდასტურებთ.",
        },
        "ru": {
            "subject": "Мы получили вашу заявку на запись — {salon}",
            "intro": "Спасибо, {name}! Мы получили вашу заявку. Салон скоро её подтвердит.",
        },
    },
    "booking_confirmed": {
        "en": {"subject": "Your appointment is confirmed — {salon}", "intro": "{name}, your appointment is confirmed. We look forward to seeing you!"},
        "ka": {"subject": "თქვენი ვიზიტი დადასტურებულია — {salon}", "intro": "{name}, თქვენი ვიზიტი დადასტურებულია. გელოდებით!"},
        "ru": {"subject": "Ваша запись подтверждена — {salon}", "intro": "{name}, ваша запись подтверждена. Будем рады вас видеть!"},
    },
    "booking_cancelled": {
        "en": {"subject": "Your appointment was cancelled — {salon}", "intro": "{name}, your appointment has been cancelled."},
        "ka": {"subject": "თქვენი ვიზიტი გაუქმდა — {salon}", "intro": "{name}, თქვენი ვიზიტი გაუქმებულია."},
        "ru": {"subject": "Ваша запись отменена — {salon}", "intro": "{name}, ваша запись отменена."},
    },
    "booking_rescheduled": {
        "en": {"subject": "Your appointment was updated — {salon}", "intro": "{name}, the details of your appointment have changed. Here are the new details:"},
        "ka": {"subject": "თქვენი ვიზიტის დეტალები შეიცვალა — {salon}", "intro": "{name}, თქვენი ვიზიტის დეტალები შეიცვალა. ახალი დეტალები:"},
        "ru": {"subject": "Ваша запись изменена — {salon}", "intro": "{name}, детали вашей записи изменились. Новые детали:"},
    },
    "reminder": {
        "en": {"subject": "Reminder: your appointment at {salon}", "intro": "{name}, this is a friendly reminder of your upcoming appointment."},
        "ka": {"subject": "შეხსენება: თქვენი ვიზიტი — {salon}", "intro": "{name}, შეგახსენებთ თქვენს მოახლოებულ ვიზიტს."},
        "ru": {"subject": "Напоминание о записи — {salon}", "intro": "{name}, напоминаем о вашей предстоящей записи."},
    },
    "staff_new_booking": {
        "en": {"subject": "New booking: {service} on {date}", "intro": "New online booking from {name} ({phone})."},
        "ka": {"subject": "ახალი ჯავშანი: {service}, {date}", "intro": "ახალი ონლაინ ჯავშანი: {name} ({phone})."},
        "ru": {"subject": "Новая запись: {service}, {date}", "intro": "Новая онлайн-запись от {name} ({phone})."},
    },
    "staff_cancellation": {
        "en": {"subject": "Cancelled: {service} on {date}", "intro": "{name} ({phone}) cancelled their appointment."},
        "ka": {"subject": "გაუქმდა: {service}, {date}", "intro": "{name} ({phone}) გააუქმა ვიზიტი."},
        "ru": {"subject": "Отмена: {service}, {date}", "intro": "{name} ({phone}) отменил(а) запись."},
    },
    "test": {
        "en": {"subject": "Test notification — {salon}", "intro": "This is a test message. Your notification channel works."},
        "ka": {"subject": "სატესტო შეტყობინება — {salon}", "intro": "ეს სატესტო შეტყობინებაა. არხი მუშაობს."},
        "ru": {"subject": "Тестовое уведомление — {salon}", "intro": "Это тестовое сообщение. Канал уведомлений работает."},
    },
}

LABELS = {
    "en": {"service": "Service", "specialist": "Specialist", "when": "When", "price": "Price", "reference": "Booking code",
           "address": "Address", "manage": "View or cancel your booking", "policy": "Cancellation policy", "phone": "Phone"},
    "ka": {"service": "სერვისი", "specialist": "სპეციალისტი", "when": "დრო", "price": "ფასი", "reference": "ჯავშნის კოდი",
           "address": "მისამართი", "manage": "ჯავშნის ნახვა ან გაუქმება", "policy": "გაუქმების წესები", "phone": "ტელეფონი"},
    "ru": {"service": "Услуга", "specialist": "Мастер", "when": "Когда", "price": "Стоимость", "reference": "Код записи",
           "address": "Адрес", "manage": "Посмотреть или отменить запись", "policy": "Правила отмены", "phone": "Телефон"},
}

WEEKDAYS = {
    "en": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    "ka": ["ორშაბათი", "სამშაბათი", "ოთხშაბათი", "ხუთშაბათი", "პარასკევი", "შაბათი", "კვირა"],
    "ru": ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"],
}
MONTHS = {
    "en": ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    "ka": ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"],
    "ru": ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
}


def format_when(dt, lang: str) -> str:
    lang = lang if lang in WEEKDAYS else "en"
    weekday = WEEKDAYS[lang][dt.weekday()]
    month = MONTHS[lang][dt.month - 1]
    if lang == "en":
        return f"{weekday}, {month} {dt.day}, {dt.year} at {dt:%H:%M}"
    return f"{weekday}, {dt.day} {month} {dt.year}, {dt:%H:%M}"


def text_for(event: str, lang: str) -> dict[str, str]:
    group = TEXTS.get(event, TEXTS["test"])
    return group.get(lang) or group["en"]


def labels_for(lang: str) -> dict[str, str]:
    return LABELS.get(lang) or LABELS["en"]
