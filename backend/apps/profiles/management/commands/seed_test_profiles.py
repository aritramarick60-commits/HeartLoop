from datetime import date

from django.core.management.base import BaseCommand

from apps.accounts.models import User
from apps.profiles.models import Interest, Profile, ProfilePhoto
from apps.profiles.serializers import ensure_default_interests

FAKE_TEST_PROFILES = [
    {
        "email": "maya.test@heartloop.fake",
        "dob": date(1998, 4, 12),
        "display_name": "Maya Kapoor",
        "gender": "woman",
        "interested_in": ["man", "non_binary", "everyone"],
        "city": "Bengaluru",
        "bio": "Filter coffee enthusiast, weekend hiker, and indie film buff.",
        "interests": ["coffee", "cinema", "travel", "photography"],
    },
    {
        "email": "arjun.test@heartloop.fake",
        "dob": date(1996, 8, 21),
        "display_name": "Arjun Mehta",
        "gender": "man",
        "interested_in": ["woman", "everyone"],
        "city": "Mumbai",
        "bio": "Acoustic guitar, late-night cooking experiments, and coastal runs.",
        "interests": ["music", "cooking", "fitness", "coffee"],
    },
    {
        "email": "riya.test@heartloop.fake",
        "dob": date(2000, 1, 19),
        "display_name": "Riya Nair",
        "gender": "woman",
        "interested_in": ["man", "woman", "everyone"],
        "city": "Pune",
        "bio": "Bookstore wanderer, dog mom, and sunrise yoga regular.",
        "interests": ["books", "pets", "yoga", "art"],
    },
    {
        "email": "kabir.test@heartloop.fake",
        "dob": date(1997, 11, 5),
        "display_name": "Kabir Verma",
        "gender": "man",
        "interested_in": ["woman", "everyone"],
        "city": "Delhi",
        "bio": "Analog photography, museum walks, and board games with friends.",
        "interests": ["photography", "art", "gaming", "cinema"],
    },
    {
        "email": "sam.test@heartloop.fake",
        "dob": date(1999, 6, 30),
        "display_name": "Samira Rao",
        "gender": "non_binary",
        "interested_in": ["everyone"],
        "city": "Hyderabad",
        "bio": "Espresso tonic fan, playlists for every mood, and slow travel.",
        "interests": ["music", "coffee", "travel", "books"],
    },
]


class Command(BaseCommand):
    help = "Seed fake 18+ test profiles for local development only."

    def handle(self, *args, **options):
        ensure_default_interests()
        created_count = 0
        for item in FAKE_TEST_PROFILES:
            user, created = User.objects.get_or_create(
                email=item["email"],
                defaults={
                    "date_of_birth": item["dob"],
                    "is_adult_verified": True,
                    "age_verification_status": User.AgeVerificationStatus.VERIFIED,
                    "is_email_verified": True,
                },
            )
            if created:
                user.set_password("TestProfile!2026")
                user.save(update_fields=["password"])
                created_count += 1

            profile, _ = Profile.objects.get_or_create(
                user=user,
                defaults={
                    "display_name": item["display_name"],
                    "bio": item["bio"],
                    "gender": item["gender"],
                    "interested_in": item["interested_in"],
                    "city": item["city"],
                    "is_profile_verified": True,
                    "is_online": True,
                },
            )
            profile.interests.set(Interest.objects.filter(slug__in=item["interests"]))
            if not profile.photos.exists():
                ProfilePhoto.objects.create(
                    profile=profile,
                    object_key=f"seed/{user.id}/avatar.svg",
                    url=f"https://api.dicebear.com/9.x/glass/svg?seed={item['display_name'].split()[0]}",
                    is_primary=True,
                    position=0,
                )

        msg = f"Seeded {created_count} new fake test profiles (total {len(FAKE_TEST_PROFILES)})."
        self.stdout.write(self.style.SUCCESS(msg))
