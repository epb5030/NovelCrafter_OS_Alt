# Build frontend static files
FROM node:22-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend ./
RUN npm run build

# Build backend code
FROM node:22-slim AS backend-builder
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm install
COPY backend ./
RUN npm run build

# Final run image
FROM node:22-slim
WORKDIR /app

# Create directory for persistent SQLite database
RUN mkdir -p /app/data

# Copy backend dependencies and compiled build
COPY --from=backend-builder /app/backend/dist ./backend/dist
COPY --from=backend-builder /app/backend/node_modules ./backend/node_modules
COPY --from=backend-builder /app/backend/package.json ./backend/package.json

# Copy frontend static build assets
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

EXPOSE 3005
ENV PORT=3005
# Reachable from outside the container; the published port decides who can connect
ENV HOST=0.0.0.0
ENV DATABASE_DIR=/app/data
ENV NODE_ENV=production

CMD ["node", "backend/dist/index.js"]
