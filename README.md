# OnThisDevice on your own server

This container image is a copy of [onthisdevice.com](https://onthisdevice.com): over 1,200 free tools for PDFs, images, video, audio, documents, AI and calculations. The tools work in the browser of the person who opens them. The container only sends static files, so your server never receives a document either.

![The start page with the search box and the most used tools](assets/screenshot-1.png)

## Run it

```sh
docker run -d --name onthisdevice --restart unless-stopped -p 8080:8080 ghcr.io/zhom/onthisdevice:latest
```

Then open `http://<address of your server>:8080`. For Docker Compose, save [compose.yaml](compose.yaml) and run `docker compose up -d`.

The image runs on amd64 and arm64. It is a download of about 840 MB, because the AI models and the pages in 11 languages are in it. There are no settings, volumes, accounts or databases. nginx runs as user 101 on port 8080 and needs a writable `/tmp` only, so a read-only container works.

## Use HTTPS for all tools

On a plain `http://192.168...` address, the browser turns some functions off for every site. PDF, image, video and audio conversion, speech to text, background removal and the calculators work without them. These need HTTPS:

- the camera, microphone and screen recorders, and the webcam and microphone tests
- hashes, encryption, keys and one-time codes: for example Hash Generator, Encrypt File, Password Protect PDF, SSH Key Generator and TOTP Generator
- Blur Faces in Video, Redact Screen Recording and Extract Frames from Video
- offline use, and the graphics card for AI tools (without it they run on the processor and take longer)

Put the container behind a reverse proxy with a certificate, or use Tailscale:

```sh
tailscale serve --bg 8080
```

## What it sends

Each response keeps the Content-Security-Policy of the site. Its `connect-src 'self' blob: data:` lets a page connect only to your own server. onthisdevice.com counts page views, and that code does nothing on another host name. Before each release, a test opens pages of the image in a browser and fails on any request to another host and on any POST. nginx keeps no access log and does not log missing pages.

Only `upgrade-insecure-requests` is taken out of the policy, because with it a page on a plain HTTP address loads no scripts.

Two extras of onthisdevice.com run on its host and are not in the image: the markdown copies of the pages, and the tool suggestions on the 404 page.

## Versions

A new image comes out each Monday when the site changed.

| Tag | What you get |
| --- | --- |
| `latest` | the newest image |
| `2027.1.4` | the image of that day |
| `2027.1.4-0c8a14d` | the same image, with the [site commit](https://github.com/zhom/onthisdevice/commits/main) in its name |

An update downloads the pages again and keeps the models, which are a separate layer.

## App stores

- Umbrel: open the App Store, choose Community App Stores in the menu, and add `https://github.com/zhom/onthisdevice-docker`.
- Unraid: save [templates/onthisdevice.xml](templates/onthisdevice.xml) in `/boot/config/plugins/dockerMan/templates-user/` and choose it under Docker, Add Container.

## Help

Report a problem with the image or a template in [the issues](https://github.com/zhom/onthisdevice-docker/issues). A bug in a tool belongs in [the repo of the site](https://github.com/zhom/onthisdevice/issues). [CONTRIBUTING.md](CONTRIBUTING.md) has the build steps.

## Star History

<a href="https://gitdebt.com/zhom/onthisdevice-docker?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/zhom/onthisdevice-docker/chart.svg?theme=dark&animate=1" />
    <img alt="Cumulative GitHub stars for zhom/onthisdevice-docker over time" src="https://api.gitdebt.com/api/repos/zhom/onthisdevice-docker/chart.svg?theme=light&animate=1" />
  </picture>
</a>

## Contributors

<a href="https://gitdebt.com/zhom/onthisdevice-docker?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/zhom/onthisdevice-docker/stats/contributors.svg?theme=dark&animate=1" />
    <img alt="Everyone who has landed commits in zhom/onthisdevice-docker, ranked by commit count" src="https://api.gitdebt.com/api/repos/zhom/onthisdevice-docker/stats/contributors.svg?theme=light&animate=1" />
  </picture>
</a>

## License

[MIT](LICENSE), as the site. The image also contains FFmpeg (GPL-2.0-or-later), libheif (LGPL-3.0) and AI models with their own licenses. Each copy lists them under `/licenses/README.txt`.
