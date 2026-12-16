FROM node:22-alpine
WORKDIR /app
COPY lib.mjs bridge.mjs ./
USER node
CMD ["node", "bridge.mjs"]
