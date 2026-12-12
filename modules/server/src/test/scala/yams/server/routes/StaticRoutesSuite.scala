package yams.server.routes

import yams.server.*

import cats.effect.Clock
import cats.effect.IO
import cats.effect.Resource
import cats.syntax.all.*
import fs2.io.file.Files
import fs2.io.file.Path
import org.http4s.*
import org.http4s.implicits.*
import org.http4s.server.websocket.WebSocketBuilder2

import munit.CatsEffectSuite
import org.typelevel.ci.*
import org.typelevel.log4cats.Logger
import org.typelevel.log4cats.slf4j.Slf4jLogger

/** The static route exercised through `Edge`, the same wrapper `Main` serves it behind. */
class StaticRoutesSuite extends CatsEffectSuite:

  private given Logger[IO] = Slf4jLogger.getLogger[IO]

  private val shell = "<html>app shell</html>"

  /** A temporary directory holding a small built app, with a `secret` file next to it. */
  private val site: Resource[IO, Path] =
    Files[IO].tempDirectory.evalMap: parent =>
      val dir = parent / "dist"
      for
        _ <- Files[IO].createDirectories(dir / "assets")
        _ <- write(dir / "index.html", shell)
        _ <- write(dir / "sw.js", "// worker")
        _ <- write(dir / "manifest.webmanifest", "{}")
        _ <- write(dir / "assets" / "x-hash.js", "console.log(1)")
        _ <- write(dir / "workbox-abc.js", "// workbox")
        _ <- Files[IO].createDirectories(dir / "icons")
        _ <- write(dir / "icons" / "icon.png", "png")
        _ <- Files[IO].createSymbolicLink(dir / "leak.txt", parent / "secret")
        _ <- Files[IO].createSymbolicLink(dir / "inner-link.js", dir / "sw.js")
        _ <- write(parent / "secret", "TOP SECRET")
      yield dir

  private def write(path: Path, text: String): IO[Unit] =
    fs2.Stream.emit(text).through(fs2.text.utf8.encode).through(Files[IO].writeAll(path)).compile.drain

  private def get(dir: Path, uri: Uri): IO[Response[IO]] =
    Edge(StaticRoutes(dir)).run(Request[IO](Method.GET, uri))

  private def check(uri: Uri)(f: (Response[IO], String) => Unit): IO[Unit] =
    site.use: dir =>
      get(dir, uri).flatMap(res => res.bodyText.compile.string.map(f(res, _)))

  private def cacheControl(res: Response[IO]): Option[String] =
    res.headers.get(ci"Cache-Control").map(_.head.value)

  test("the root serves index.html and is never cached"):
    check(uri"/"): (res, body) =>
      assertEquals(res.status, Status.Ok)
      assertEquals(body, shell)
      assertEquals(cacheControl(res), Some("no-cache"))

  test("a join link with a query serves the app"):
    check(uri"/?codigo=ABC234"): (res, body) =>
      assertEquals((res.status, body), (Status.Ok, shell))

  test("an unknown path falls back to index.html"):
    check(uri"/lobby/whatever"): (res, body) =>
      assertEquals((res.status, body), (Status.Ok, shell))
      assertEquals(cacheControl(res), Some("no-cache"))

  test("the service worker and manifest are never cached"):
    List(uri"/sw.js", uri"/manifest.webmanifest").traverse_ : uri =>
      check(uri): (res, _) =>
        assertEquals(res.status, Status.Ok)
        assertEquals(cacheControl(res), Some("no-cache"))

  test("a hashed asset is served with a long immutable cache"):
    check(uri"/assets/x-hash.js"): (res, body) =>
      assertEquals((res.status, body), (Status.Ok, "console.log(1)"))
      assertEquals(cacheControl(res), Some("public, max-age=31536000, immutable"))

  test("a missing asset is a 404, not the app shell"):
    check(uri"/assets/gone.js"): (res, _) =>
      assertEquals(res.status, Status.NotFound)

  test("an unknown /api path stays the JSON 404"):
    check(uri"/api/v1/nope"): (res, body) =>
      assertEquals(res.status, Status.NotFound)
      assert(body.contains("NOT_FOUND"), body)

  test("HEAD is served like GET, without a body"):
    site.use: dir =>
      Edge(StaticRoutes(dir))
        .run(Request[IO](Method.HEAD, uri"/sw.js"))
        .map(r => assertEquals(r.status, Status.Ok))

  test("workbox files are revalidated and icons cached for a day"):
    check(uri"/workbox-abc.js")((res, _) => assertEquals(cacheControl(res), Some("no-cache"))) *>
      check(uri"/icons/icon.png")((res, _) =>
        assertEquals(cacheControl(res), Some("public, max-age=86400"))
      )

  test("a symlink pointing outside the directory is not followed"):
    check(uri"/leak.txt"): (_, body) =>
      assert(!body.contains("TOP SECRET"), body)
      assertEquals(body, shell)

  test("a symlink that stays inside the directory is served"):
    check(uri"/inner-link.js")((_, body) => assertEquals(body, "// worker"))

  test("validate accepts a built app and names what is wrong otherwise"):
    site.use: dir =>
      for
        ok      <- StaticRoutes.validate(dir)
        missing <- StaticRoutes.validate(dir / "nope")
        empty   <- StaticRoutes.validate(dir / "assets")
      yield
        assertEquals(ok, Right(dir))
        assert(missing.left.exists(_.contains("not a directory")), missing.toString)
        assert(empty.left.exists(_.contains("no index.html")), empty.toString)

  test("composed like Main, the API keeps answering and unknown /api paths stay JSON 404s"):
    for
      repo <- InMemoryGameRepository.make
      hub  <- GameHub.make
      ids  <- TestIdSource.make
      ws   <- WebSocketBuilder2[IO]
      service = GameService(repo, hub, ids, Clock[IO])
      result <- site.use: dir =>
        val app = Edge(GameRoutes(service) <+> LiveRoutes(service, ws) <+> StaticRoutes(dir))
        def run(req: Request[IO]) =
          app.run(req).flatMap(r => r.bodyText.compile.string.map((r.status, _)))
        for
          created <- run(Request[IO](Method.POST, uri"/api/v1/games").withEntity(
            """{"playerName":"Ana"}"""
          ).withContentType(headers.`Content-Type`(MediaType.application.json)))
          nope <- run(Request[IO](Method.GET, uri"/api/v1/nope"))
          page <- run(Request[IO](Method.GET, uri"/lobby"))
        yield (created, nope, page)
    yield
      assertEquals(result._1._1, Status.Created)
      assertEquals(result._2._1, Status.NotFound)
      assert(result._2._2.contains("NOT_FOUND"), result._2._2)
      assertEquals(result._3, (Status.Ok, shell))

  test("only GET is served"):
    site.use: dir =>
      Edge(StaticRoutes(dir)).run(Request[IO](Method.POST, uri"/")).map(r =>
        assertEquals(r.status, Status.NotFound)
      )

  test("paths that climb out of the directory never serve a file outside it"):
    val attempts = List(
      uri"/../secret",
      uri"/assets/../../secret",
      Uri.unsafeFromString("/%2e%2e/secret"),
      Uri.unsafeFromString("/assets/%2e%2e/%2e%2e/secret"),
      Uri.unsafeFromString("/..%2Fsecret"),
      Uri.unsafeFromString("/%2Fetc/passwd"),
      Uri.unsafeFromString("//etc/passwd"),
      Uri.unsafeFromString("/..%5Csecret"),
    )
    attempts.traverse_ : uri =>
      check(uri): (res, body) =>
        assert(!body.contains("TOP SECRET"), s"$uri leaked: $body")
        assert(!body.contains("root:"), s"$uri leaked: $body")
        assert(res.status != Status.Ok || body == shell, s"$uri -> ${res.status}")
end StaticRoutesSuite
