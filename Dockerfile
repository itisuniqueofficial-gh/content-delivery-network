# Two-stage image: build the static site with Jekyll, then serve it and the diagnostics API with Node.
FROM ruby:3.3-slim AS site
WORKDIR /src
RUN apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*
COPY Gemfile ./
RUN bundle install
COPY . .
RUN JEKYLL_ENV=production bundle exec jekyll build

FROM node:22-slim
ENV NODE_ENV=production PORT=8080 STATIC_DIR=/app/_site
WORKDIR /app
COPY server ./server
COPY package.json ./
COPY --from=site /src/_site ./_site
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.js"]
