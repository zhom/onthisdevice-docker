# Contributing

This repo holds the container image and the app store files. A bug in a tool belongs in [zhom/onthisdevice](https://github.com/zhom/onthisdevice/issues).

Build and test the image:

```sh
git clone https://github.com/zhom/onthisdevice site
git -C site checkout "$(cat site.commit)"
(cd site && npm ci && npm run build:ci)   # downloads about 420 MB of models, uses about 6 GB of disk
npm ci
npm test
npm run prepare-site
docker build -t onthisdevice:test .
docker run -d --name onthisdevice-test -p 8080:8080 onthisdevice:test
npx playwright install chromium
node test/image.mjs --base http://<address of this computer>:8080 --site site
node test/tools.mjs --base http://<address of this computer>:8080 --site site --only merge-pdf
docker rm -f onthisdevice-test
```

To use every tool of the image, start the Image workflow with "every tool". A tool that works only over HTTPS is in `test/needs-https.json`.

Tick the box for the [Contributor License Agreement](CONTRIBUTOR_LICENSE_AGREEMENT.md) in the pull request.
