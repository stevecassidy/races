#!/usr/bin/python
#
# Copyright 2023 Google LLC
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#      http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

from django.test import TestCase
from django.urls import reverse
from django.contrib.auth.models import User
from django_webtest import WebTest
from webtest import Upload
import datetime
import csv
import tempfile
import random

from races.apps.cabici.models import Club, Rider, Membership

TESTFILE = "races/apps/cabici/tests/worldtour-riders-justgo.xlsx"


class JustGoTests(TestCase):
    fixtures = ["clubs", "users", "riders"]

    def test_update_from_spreadsheet(self):
        """Update user data from a spreadsheet like those from JustGo"""

        self.lotto = Club.objects.get(slug="LTS")
        self.mov = Club.objects.get(slug="MOV")
        self.oge = Club.objects.get(slug="OGE")

        cyclingnsw, created = Club.objects.get_or_create(name="CyclingNSW", slug="CNSW")

        valverde = User.objects.get(pk=2531)
        # add membership for this year
        membership = Membership(rider=valverde.rider, club=self.mov, date=datetime.date(2021, 12, 1))
        membership.save()

        # a user with missing data
        usernodob = User(
            first_name="Steve", last_name="Cassidy", username="stevecassidy", email="steve.cassidy@gmail.com"
        )
        usernodob.save()
        usernodob.rider = Rider(user=usernodob, licenceno="135630")
        usernodob.rider.club = cyclingnsw
        usernodob.rider.save()

        # give Tim a membership that is not in the spreadsheet and should be deleted
        tim = User.objects.get(last_name="WELLENS")
        tim_membership = Membership(rider=tim.rider, club=self.oge, date=datetime.date(2027, 12, 1))
        tim_membership.save()

        with open(TESTFILE, "rb") as fd:
            result = Rider.objects.update_from_justgo_spreadsheet(self.mov, TESTFILE)

            self.assertEqual(dict, type(result))
            self.assertIn("updated", result)
            self.assertIn("added", result)

            updated_users = [u["user"] for u in result["updated"]]

            # Valverde should be updated, get the new record
            valverde = User.objects.get(pk=2531)

            self.assertIn(valverde, updated_users)
            # his DOB should now be 2000-07-06
            self.assertEqual(valverde.rider.dob, datetime.date(2000, 7, 6))
            # and gender should have changed to F
            self.assertEqual(valverde.rider.gender, "F")

            # expect one new rider
            self.assertEqual(1, len(result["added"]))
            # and their club should be set
            self.assertEqual(self.mov, result["added"][0].rider.club)
            # and they should have a licence number from the excel file
            self.assertEqual(result["added"][0].rider.licenceno, "100001")

            # re-fetch this user to check db updates
            usernodob = User.objects.get(last_name="Cassidy")
            self.assertIn(usernodob, updated_users)
            self.assertEqual("M", usernodob.rider.gender)
            self.assertEqual("2000", usernodob.rider.postcode)

            # club should be updated
            self.assertEqual(self.mov, usernodob.rider.club)

            # diego should only have one race membership for 2027 and it expires on 29 Sep 2027
            diego = User.objects.get(last_name="ULISSI")
            diego_memberships = Membership.objects.filter(rider=diego.rider, date__year=2027)
            self.assertEqual(len(diego_memberships), 1)
            self.assertEqual(diego_memberships[0].date, datetime.date(2027, 7, 2))
            self.assertEqual(diego_memberships[0].category, "Race")

            # Mark is a non-riding member
            soler = User.objects.get(last_name="SOLER")
            soler_memberships = Membership.objects.get(rider=soler.rider, date__year=2027)
            self.assertEqual(soler_memberships.category, "Ride")

            # Boris's has a new postcode
            boris = User.objects.get(last_name="VALLEE")
            self.assertEqual(boris.rider.postcode, "2000")

            # Tim is an add-on member for MOV
            # should be flagged as add-on
            # with main club as LOTTO
            tim_membership_mov = Membership.objects.get(rider=tim.rider, club=self.mov, date__year=2027)
            self.assertTrue(tim_membership_mov.add_on)
            tim_membership_lotto = Membership.objects.get(rider=tim.rider, club=self.lotto, date__year=2027)
            self.assertFalse(tim_membership_lotto.add_on)
            # OGE membership for Tim should be removed as it is no longer valid per the spreadsheet
            with self.assertRaises(Membership.DoesNotExist):
                Membership.objects.get(rider=tim.rider, club=self.oge, date__year=2027)

    def test_update_from_uploaded_contents(self):
        """The view passes the uploaded file's bytes rather than a path"""

        club = Club.objects.get(slug="MOV")
        with open(TESTFILE, "rb") as fd:
            content = fd.read()

        result = Rider.objects.update_from_justgo_spreadsheet(club, content)

        self.assertEqual(dict, type(result))
        # the file was read and processed: riders were added and updated
        self.assertTrue(len(result["added"]) > 0)
        self.assertTrue(len(result["updated"]) > 0)


class MembershipCategoryTests(TestCase):
    """Club members are eligible to race in club races, as are Race members"""

    fixtures = ["clubs", "users", "riders"]

    def make_sheet(self, rows):
        """Build a JustGo style spreadsheet in memory, return its bytes"""
        import io
        import openpyxl

        headers = [
            "Surname",
            "Firstname",
            "MID",
            "Primary Club",
            "Email Address",
            "DOB",
            "Gender",
            "Contact Number",
            "Membership",
            "Additional Clubs",
            "Start Date",
            "Expiry Date",
            "Type",
            "State",
        ]
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.append(headers)
        for row in rows:
            ws.append(row)
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    def row(self, surname, mid, membership):
        expiry = datetime.date(datetime.date.today().year + 1, 6, 30)
        return [
            surname,
            "Test",
            mid,
            "MOVISTAR TEAM",
            surname.lower() + "@example.com",
            datetime.date(1990, 1, 1),
            "Male",
            "0400000000",
            membership,
            "",
            datetime.date(2020, 1, 1),
            expiry,
            "ClubPlus",
            "Active",
        ]

    def test_club_category_imported(self):
        """Club, Race and Ride memberships are imported with their category"""

        club = Club.objects.get(slug="MOV")
        content = self.make_sheet(
            [
                self.row("CLUBBER", "AC900001", "Club"),
                self.row("RACER", "AC900002", "Race"),
                self.row("RIDER", "AC900003", "Ride"),
                self.row("ADDON", "AC900004", "Former Club Add-On (Ride)"),
            ]
        )

        Rider.objects.update_from_justgo_spreadsheet(club, content)

        categories = {
            surname: Membership.objects.get(rider__user__last_name=surname).category
            for surname in ["CLUBBER", "RACER", "RIDER", "ADDON"]
        }
        self.assertEqual(categories, {"CLUBBER": "Club", "RACER": "Race", "RIDER": "Ride", "ADDON": "Ride"})

    def test_lapsed_members_revoked(self):
        """A current member who is not in the spreadsheet has their membership
        for this club revoked, memberships for other clubs are untouched"""

        club = Club.objects.get(slug="MOV")
        otherclub = Club.objects.get(slug="OGE")
        today = datetime.date.today()
        future = datetime.date(today.year + 1, 1, 1)

        # a current member of MOV who is not in the uploaded spreadsheet
        lapsed = User.objects.create(username="lapsedrider", first_name="Lapsed", last_name="RIDER")
        lapsed.rider = Rider.objects.create(user=lapsed, club=club, licenceno="900500")
        Membership.objects.create(rider=lapsed.rider, club=club, date=future, category="race")
        Membership.objects.create(rider=lapsed.rider, club=otherclub, date=future, category="race")

        content = self.make_sheet([self.row("RACER", "AC900002", "Race")])

        result = Rider.objects.update_from_justgo_spreadsheet(club, content)

        self.assertIn(lapsed, result["revoked"])
        # membership for this club is gone
        self.assertFalse(Membership.objects.filter(rider=lapsed.rider, club=club).exists())
        # membership for the other club remains
        self.assertTrue(Membership.objects.filter(rider=lapsed.rider, club=otherclub).exists())

    def test_is_racing(self):
        """Only Race and Club memberships are racing memberships"""

        club = Club.objects.get(slug="MOV")
        rider = Rider.objects.first()
        self.assertTrue(Membership(rider=rider, club=club, category="Race").allows_racing)
        self.assertTrue(Membership(rider=rider, club=club, category="Club").allows_racing)
        self.assertFalse(Membership(rider=rider, club=club, category="Ride").allows_racing)

    def test_statistics_count_racing_and_club(self):
        """Dashboard counts racing members (race and club) and club members separately"""

        club = Club.objects.get(slug="MOV")
        today = datetime.date.today()
        future = datetime.date(today.year + 1, 1, 1)
        for i, category in enumerate(["Race", "Club", "Club", "Ride"]):
            user = User.objects.create(username="statsrider%d" % i)
            user.rider = Rider.objects.create(user=user, club=club, licenceno=str(900100 + i))
            Membership.objects.create(rider=user.rider, club=club, date=future, category=category)

        stats = club.statistics()
        self.assertEqual(3, stats["racemembers"])
        self.assertEqual(2, stats["clubmembers"])
        self.assertEqual(1, stats["ridemembers"])
