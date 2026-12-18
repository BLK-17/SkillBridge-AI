# ============================================================
# BUILD STAGE
# ============================================================

FROM node:22-alpine AS build

WORKDIR /app

# Copy package files first for Docker cache
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json

# Install dependencies
RUN npm ci --workspace apps/web

# Copy application source
COPY apps/web ./apps/web
COPY shared ./shared

# Build Vite application
RUN NODE_OPTIONS=--max-old-space-size=384 RAYON_NUM_THREADS=2 npm --workspace apps/web run build


# ============================================================
# PRODUCTION STAGE
# ============================================================

FROM nginx:alpine

# Remove default nginx configuration
RUN rm /etc/nginx/conf.d/default.conf

# Copy our SPA nginx configuration
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

# Copy Vite production build
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

# Start nginx
CMD ["nginx", "-g", "daemon off;"]
