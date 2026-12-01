# Frontend: derle, nginx ile alt yolda (BASE_PATH) sun; /api ve WebSocket'i backend'e aktar.
FROM node:22-alpine AS build
ARG BASE_PATH=/hk417a1/
RUN npm install -g pnpm@12.4.2
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
COPY scripts ./scripts
RUN pnpm install --frozen-lockfile
COPY . .
ENV VITE_API_URL=${BASE_PATH}api
RUN pnpm exec tsc -b && pnpm exec vite build --base=${BASE_PATH}

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html/hk417a1
EXPOSE 80
