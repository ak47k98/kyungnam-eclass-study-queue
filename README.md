# Kyungnam e-Class Study Queue

Tampermonkey userscript for the Kyungnam e-Class site. It provides a course queue, incomplete-lesson overview, current-course/global selection, and Chinese, English and Korean interfaces.

## Installation

Install Tampermonkey in a supported browser, then install `outputs/kyungnam-study-queue.user.js` from this repository or its release. Open e-Class and use the floating queue button. Keep the management tab open while the queue runs.

## Playback and attendance

The rate selector requests speeds from 1× to 16×; actual playback and credited attendance depend on the browser and the platform. Higher speed does not guarantee proportionally shorter credited time. The script uses the site's attendance/exit control and checks the returned platform record. Media or attendance behavior and full automatic progression vary by course and have not been verified for every course.

## Build and test

Requires Python 3 and Node.js. From the repository root:

```sh
KY_UPDATE_BASE= python3 work/userscript/build.py
node --test work/userscript/test.mjs work/extension/test/*.test.mjs
```

The empty `KY_UPDATE_BASE` produces a script without an automatic update URL. To configure an update endpoint for your own build, copy `work/userscript/local.config.example.json` to `local.config.json` and set `updateBase`. Only use an endpoint you trust.

The repository excludes local course-page captures, account data, and local configuration. The attendance parser tests use a synthetic fixture.
