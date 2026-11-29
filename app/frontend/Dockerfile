# Stage 1: sirf production dependencies install karo
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Stage 2: chhoti aur secure runtime image
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server.js ./
COPY public ./public
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
# UID 1000 = "node" user (root nahi)
USER 1000
EXPOSE 3000
CMD ["node", "server.js"]
