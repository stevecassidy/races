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

from races.settings.development import *

STATICFILES_STORAGE = 'django.contrib.staticfiles.storage.StaticFilesStorage'

# keep test output clean, raise this to see application logging in tests
LOGGING['root']['level'] = 'WARNING'
for _logger in LOGGING['loggers'].values():
    _logger['level'] = 'WARNING'
# tests deliberately provoke 400/403 responses which django.request logs
# (with tracebacks) at WARNING
LOGGING['loggers']['django.request']['level'] = 'ERROR'

