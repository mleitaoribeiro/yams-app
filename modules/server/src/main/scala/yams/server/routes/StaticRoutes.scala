package yams.server.routes

import cats.data.OptionT
import cats.effect.IO
import fs2.io.file.Files
import fs2.io.file.Path
import org.http4s.*
import org.http4s.headers.`Cache-Control`

import org.typelevel.ci.*

/**
 * Serves the built frontend from a directory: the file a path names, else `index.html`, so the single-page
 * app can open on any address (`/`, `/?codigo=ABC234`, a reloaded screen).
 */
object StaticRoutes:

  private val IndexName = "index.html"

  // The app shell and the service worker must be re-checked on every load, or a deploy never reaches phones.
  private val revalidate = `Cache-Control`(CacheDirective.`no-cache`())
  // Files under /assets/ carry a content hash in their name, so a given URL never changes.
  private val forever         = Header.Raw(ci"Cache-Control", "public, max-age=31536000, immutable")
  private val RevalidateNames = Set(IndexName, "sw.js", "manifest.webmanifest")
  // Icons are not hashed, but they rarely change: a day is long enough to save traffic, short enough to fix.
  private val daily = Header.Raw(ci"Cache-Control", "public, max-age=86400")

  /**
   * Checks at startup that `dir` is a directory holding `index.html`; the message names what is wrong. A typo
   * in the setting would otherwise start a server that answers 404 to everything.
   */
  def validate(dir: Path): IO[Either[String, Path]] =
    for
      isDir    <- Files[IO].isDirectory(dir)
      hasIndex <- Files[IO].isRegularFile(dir / IndexName)
    yield
      if !isDir then Left(s"YAMS_STATIC_DIR is not a directory: $dir")
      else if !hasIndex then Left(s"YAMS_STATIC_DIR has no $IndexName: $dir")
      else Right(dir)

  /**
   * GET and HEAD routes over `dir`. Never matches `/api/...`, so unknown API paths keep the JSON 404 from
   * [[Edge]]; a missing file under `/assets/` is a plain 404 rather than the app shell.
   */
  def apply(dir: Path): HttpRoutes[IO] =
    val root = dir.absolute.normalize
    HttpRoutes[IO]: req =>
      if req.method != Method.GET && req.method != Method.HEAD then OptionT.none
      else
        val segments = req.uri.path.segments.map(_.decoded()).filter(_.nonEmpty).toList
        segments match
          case "api" :: _           => OptionT.none
          case _ if !safe(segments) => OptionT.none
          case _                    => serve(root, segments, req)

  // Decoded segments, so %2e%2e arrives as "..". A separator inside a segment (from %2F) could point
  // outside the directory once joined, so it is refused too.
  private def safe(segments: List[String]): Boolean =
    segments.forall(s =>
      s != ".." && s != "." && !s.contains('/') && !s.contains('\\') && !s.contains('\u0000')
    )

  private def serve(root: Path, segments: List[String], req: Request[IO]): OptionT[IO, Response[IO]] =
    val requested = segments.foldLeft(root)(_ / _)
    val file      =
      if segments.isEmpty then OptionT.none[IO, Response[IO]]
      else OptionT.liftF(staysInside(root, requested)).filter(identity).flatMap(_ => lookup(requested, req))
    file
      .orElse(if isAsset(segments) then OptionT.none else lookup(root / IndexName, req))
      .map(res => withCache(res, segments))

  // Real paths, so a symlink inside the directory that points outside it is not followed. A path that does
  // not exist has no real path and is not served.
  private def staysInside(root: Path, requested: Path): IO[Boolean] =
    (for
      realRoot <- Files[IO].realPath(root)
      real     <- Files[IO].realPath(requested)
    yield real.startsWith(realRoot)).handleError(_ => false)

  private def isAsset(segments: List[String]): Boolean = segments.headOption.contains("assets")

  private def lookup(path: Path, req: Request[IO]): OptionT[IO, Response[IO]] =
    StaticFile.fromPath(path, Some(req))

  private def withCache(res: Response[IO], segments: List[String]): Response[IO] =
    val name = segments.lastOption.getOrElse(IndexName)
    if isAsset(segments) then res.putHeaders(forever)
    else if segments.headOption.contains("icons") then res.putHeaders(daily)
    else if RevalidateNames.contains(name) || name.startsWith("workbox-") ||
      res.contentType.exists(_.mediaType == MediaType.text.html)
    then
      res.putHeaders(revalidate)
    else res
end StaticRoutes
