FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node mahjong.cjs ws-LICENSE.txt ./
ENV NODE_ENV=production MAHJONG_RUNTIME=cloudbase PORT=8080
USER node
EXPOSE 8080
CMD ["node", "mahjong.cjs"]
