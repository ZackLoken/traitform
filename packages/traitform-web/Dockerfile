# Built by tools/build_image.py, which passes BUILD (the lock under image/), REPOSITORY and COMMIT.
FROM node:22.23.4@sha256:7702d8aa4d5910871692af4480eb3ba86f23047a6417a44d857d06c95d060d3f AS page
WORKDIR /app/packages/traitform-web/frontend
COPY packages/traitform-web/frontend/ ./
RUN npm ci --no-fund --no-audit && npm run build

FROM python:3.13.18-slim-trixie@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7 AS base
# The moment of Debian's archive the base was made from, which its debian.sources names.
ARG DEBIAN_SNAPSHOT=20261123T000000Z
# GDAL needs libexpat, torch libgomp, opencv libGL and GLib; socat is the forwarder.
# A snapshot's Release files are past their date, so apt is told not to refuse them for it.
RUN apt-get update -o Acquire::Check-Valid-Until=false --snapshot "$DEBIAN_SNAPSHOT" \
    && apt-get install -y --no-install-recommends --snapshot="$DEBIAN_SNAPSHOT" \
        libexpat1=2.9.0-1~deb13u1 libgomp1=14.2.0-19 libgl1=1.7.0-1+b2 \
        libglib2.0-0t64=2.84.4-3~deb13u5 socat=1.8.0.3-1+deb13u1 \
    && rm -rf /var/lib/apt/lists/*
ARG BUILD
COPY packages/traitform-web/image/${BUILD}.txt /tmp/lock.txt
RUN pip install --no-cache-dir --require-hashes --no-deps \
        --extra-index-url "https://download.pytorch.org/whl/${BUILD}" -r /tmp/lock.txt \
    && rm /tmp/lock.txt

# The packages are built into wheels in this stage, so that their sources stay out of the image.
FROM base AS wheels
WORKDIR /src
COPY packages/ packages/
COPY --from=page /app/packages/traitform-web/src/traitform_web/static/ packages/traitform-web/src/traitform_web/static/
ARG REPOSITORY
ARG COMMIT
RUN PYTHONPATH=packages/traitform-mcp/src python -c 'import sys; from pathlib import Path; from traitform_mcp.source import PACKAGES, write_source_file; [write_source_file(next(Path("packages").glob(f"*/src/{name}")), *sys.argv[1:]) for name in PACKAGES]' "$REPOSITORY" "$COMMIT" \
    && pip wheel --no-cache-dir --no-deps --no-build-isolation --wheel-dir /wheels \
    packages/traitform-store \
    packages/traitform-annotation \
    packages/traitform-mcp \
    packages/traitform-web

FROM base
RUN --mount=type=bind,from=wheels,source=/wheels,target=/wheels \
    pip install --no-cache-dir --no-deps /wheels/*.whl && pip check
ARG REPOSITORY
ARG COMMIT
LABEL org.opencontainers.image.source="$REPOSITORY" org.opencontainers.image.revision="$COMMIT"

# uid 1000 owns what Docker Desktop writes in a mounted folder; the volume takes /institution's owner.
RUN useradd --create-home --uid 1000 traitform \
    && useradd --system --no-create-home --shell /usr/sbin/nologin forwarder \
    && mkdir /institution && chown traitform:traitform /institution
ENV TRAITFORM_WORKSPACE=/institution
CMD ["python", "-m", "traitform_web.container", "start"]
