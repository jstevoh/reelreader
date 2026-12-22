# Fetching from YouTube: what fails, and what helps

What `reelreader fetch` and watching a link are built on (PLAN R-312). Read from yt-dlp 2026.12.12's
own source and from failures met in use, December 2026.

| What yt-dlp says | What it means | What helps |
|---|---|---|
| "Requested format is not available", often under "n challenge solving failed" | yt-dlp or its solver is behind YouTube's page. The video is fine | update yt-dlp |
| "No supported JavaScript runtime could be found" | nothing to run the solver with | Deno 2.3+, or Node 22+ (reelreader turns Node on; yt-dlp alone looks only for Deno) |
| "Sign in to confirm you're not a bot", or a captcha | YouTube wants a person: a datacenter address, or too many downloads | stop, and leave it an hour or more |
| "rate-limited by YouTube for up to an hour", 429 | asked too often | the same |
| "HTTP Error 403" on the file | the link went bad or was refused | one more try, from nothing |

- **Age.** yt-dlp warns about itself at 90 days. One 57 days old already failed on every video tried,
  and updating it was the whole fix, so reelreader speaks up at 30.
- **pip.** `pip install yt-dlp` leaves the solver out. It is `pip install -U "yt-dlp[default]"`.
- **Check without asking YouTube.** `yt-dlp -v` with no link prints its version, solver and
  runtimes. `reelreader fetch --check` reads that.
- **Pace.** 20 seconds between videos is the top of yt-dlp's own `-t sleep` range. In use one home
  connection was asked to sign in after about ten downloads. How much the pause buys is not measured.
- **Cookies.** Not used and not asked for. They are a login.
