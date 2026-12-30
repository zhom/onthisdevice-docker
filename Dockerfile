# The build context holds the site that scripts/prepare.mjs made from its static build.
FROM nginx:1.30-alpine-slim

# The AI models and engines change rarely. Their own layer keeps an update small.
COPY build/heavy/ /
COPY build/pages/ /
COPY nginx.conf build/conf/site.conf /etc/nginx/

LABEL org.opencontainers.image.title="OnThisDevice" \
      org.opencontainers.image.description="PDF, image, video, audio, AI and calculator tools that run in the browser. Files stay on the visitor's device." \
      org.opencontainers.image.url="https://onthisdevice.com" \
      org.opencontainers.image.documentation="https://github.com/zhom/onthisdevice-docker#readme" \
      org.opencontainers.image.source="https://github.com/zhom/onthisdevice-docker" \
      org.opencontainers.image.licenses="MIT AND GPL-2.0-or-later AND LGPL-3.0-or-later"

USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/robots.txt || exit 1
ENTRYPOINT ["nginx", "-g", "daemon off;"]
CMD []
