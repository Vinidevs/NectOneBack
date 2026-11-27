# ── Build ─────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache openssl
COPY package*.json ./
RUN npm ci
COPY . .
# O prisma.config.ts exige DATABASE_URL; no build basta um valor qualquer.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
 && npx tsc -p tsconfig.build.json

# ── Runtime ───────────────────────────────────────────────────────────────────
# node_modules completo (com devDeps): o tsx é usado pelo seed de demonstração.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src ./src
COPY --from=builder /app/prisma ./prisma
COPY package*.json prisma.config.ts tsconfig.json ./
# Sem root: o processo roda como o usuário "node" da imagem.
RUN mkdir -p uploads && chown node:node uploads
USER node
EXPOSE 3333
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
