#!/usr/bin/python
#
# Copyright 2023 Steve Cassidy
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

"""
Created on Apr 15, 2013

@author: steve
"""

from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User

from races.apps.cabici.models import (
    Club,
    ClubGrade,
    ClubRole,
    ContentPage,
    PointScore,
    Post,
    Race,
    RaceCourse,
    RaceResult,
    RaceStaff,
    Rider,
    UserRole,
)

admin.site.register(Club)


class RaceStaffAdmin(admin.StackedInline):
    model = RaceStaff


class RaceAdmin(admin.ModelAdmin):
    model = Race
    date_hierarchy = "date"
    list_display = ["date", "club", "title", "location", "status"]
    list_filter = ["club", "location", "status"]
    list_editable = ["status", "location"]
    actions = ["make_published", "make_draft", "make_withdrawn"]
    save_as = True
    inlines = (RaceStaffAdmin,)

    def make_published(self, request, queryset):
        self.set_status(request, queryset, "p")

    def make_draft(self, request, queryset):
        self.set_status(request, queryset, "d")

    def make_withdrawn(self, request, queryset):
        self.set_status(request, queryset, "w")

    def set_status(self, request, queryset, status):
        rows_updated = queryset.update(status=status)
        if rows_updated == 1:
            message_bit = "1 race was"
        else:
            message_bit = "%s races were" % rows_updated
        self.message_user(request, "%s successfully marked as %s." % (message_bit, status))

    class Meta:
        pass


admin.site.register(Race, RaceAdmin)


class PointScoreAdmin(admin.ModelAdmin):
    pass


admin.site.register(PointScore, PointScoreAdmin)


class RaceCourseAdmin(admin.ModelAdmin):
    pass


admin.site.register(RaceCourse, RaceCourseAdmin)


class ClubGradeAdmin(admin.ModelAdmin):
    pass


admin.site.register(ClubGrade, ClubGradeAdmin)


class ClubRoleAdmin(admin.ModelAdmin):
    pass


admin.site.register(ClubRole, ClubRoleAdmin)


class RiderInline(admin.StackedInline):
    model = Rider
    can_delete = False


class UserRoleInline(admin.StackedInline):
    model = UserRole
    can_delete = True


# Define a new User admin
class CabiciUserAdmin(UserAdmin):
    inlines = (RiderInline, UserRoleInline)


# Re-register UserAdmin
admin.site.unregister(User)
admin.site.register(User, CabiciUserAdmin)


class RaceResultAdmin(admin.ModelAdmin):
    pass


admin.site.register(RaceResult, RaceResultAdmin)


@admin.register(ContentPage)
class ContentPageAdmin(admin.ModelAdmin):
    list_display = ("title", "club", "slug", "status", "published_at", "updated_at")
    list_filter = ("status", "club")
    search_fields = ("title", "slug", "content")
    prepopulated_fields = {"slug": ("title",)}


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ("title", "club", "slug", "status", "author", "published_at")
    list_filter = ("status", "club")
    search_fields = ("title", "slug", "excerpt", "content")
    prepopulated_fields = {"slug": ("title",)}
    raw_id_fields = ("author",)
