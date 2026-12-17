"""Pagination for the contract-first v1 API.

Values lifted from the legacy API's ``StandardResultsSetPagination`` so
existing race-day clients keep their sync behaviour: 200 results by default,
caller-tunable via ``?page_size=`` up to a hard maximum of 1000.
"""

from rest_framework.pagination import PageNumberPagination


class StandardResultsSetPagination(PageNumberPagination):
    """Page-number pagination: 200 default, 1000 max."""

    page_size = 200
    page_size_query_param = "page_size"
    max_page_size = 1000
