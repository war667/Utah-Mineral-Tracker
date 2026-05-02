FROM node:20-alpine
WORKDIR /app
COPY server.js .
COPY utah_mineral_tracker.html .
EXPOSE 80
CMD ["node", "server.js"]
