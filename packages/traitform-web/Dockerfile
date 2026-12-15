FROM node:22.23 AS frontend-builder
WORKDIR /app
COPY packages/traitform-web/frontend/ packages/traitform-web/frontend/
WORKDIR /app/packages/traitform-web/frontend
RUN npm ci --no-fund --no-audit && npm run build

FROM python:3.13-slim
WORKDIR /app

# rasterio's bundled GDAL needs libexpat; torch's OpenMP runtime needs libgomp; the opencv-python
# wheel the packages declare needs libGL and, for its bundled Qt, GLib. None ships in the slim base.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libexpat1 libgomp1 libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu

COPY packages/traitform-store/ packages/traitform-store/
COPY packages/traitform-annotation/ packages/traitform-annotation/
COPY packages/traitform-mcp/ packages/traitform-mcp/
COPY packages/traitform-web/ packages/traitform-web/

# The builder's package source holds the built bundle alone; the install below carries it.
COPY --from=frontend-builder /app/packages/traitform-web/src/ packages/traitform-web/src/

RUN pip install --no-cache-dir \
    packages/traitform-store \
    packages/traitform-annotation \
    packages/traitform-mcp \
    packages/traitform-web

CMD ["python", "-m", "traitform_web"]
