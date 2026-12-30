# OnThisDevice on your own server

A container image of [onthisdevice.com](https://onthisdevice.com): over 1,200 free tools for PDFs, images, video, audio, documents, AI and calculations. Each tool does its work in the browser of the person who opens the page. The container only sends static files, so your server never receives a document either.

## Run it

```sh
docker run -d --name onthisdevice --restart unless-stopped -p 8080:8080 ghcr.io/zhom/onthisdevice:latest
```

Then open `http://<address of the server>:8080`. Or save [compose.yaml](compose.yaml) and run `docker compose up -d`.

There are no settings, volumes, accounts or databases. The process runs as user 101 on port 8080, and works with a read-only file system when `/tmp` is a tmpfs. The image has a health check.
