# Build context: repository root (see docker-compose.yml: context: ..)
FROM node:22-alpine AS front
WORKDIR /app/front
COPY front/package*.json ./
RUN npm ci
COPY front/ ./
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production TZ=Europe/Warsaw PORT=3000
RUN apk add --no-cache tzdata
WORKDIR /app/back
COPY back/package*.json ./
RUN npm ci --omit=dev
COPY back/ ./
COPY STOPS.json /app/STOPS.json
COPY --from=front /app/front/dist /app/front/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1
CMD ["node", "index.js"]
