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

import os

bind = "0.0.0.0"

# send all gunicorn logs to the container's stdout/stderr so that they
# are visible via `docker compose logs` / `docker logs`
accesslog = "-"
errorlog = "-"
loglevel = os.environ.get("GUNICORN_LOG_LEVEL", "info")
# anything the app writes directly to stdout/stderr (eg. print statements,
# tracebacks) is captured into the error log rather than being discarded
capture_output = True

def pre_request(worker, req):
    # pretend the request came over https
    if os.environ.get("GUNICORN_REWRITE_HTTPS") == "1":
        req.scheme = 'https'
    