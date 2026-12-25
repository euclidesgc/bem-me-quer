FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY site/ site/
COPY server/ server/
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production DB_PATH=/data/bem-me-quer.db PORT=3000
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
CMD ["node", "server/index.js"]
