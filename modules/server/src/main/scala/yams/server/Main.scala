package yams.server

import yams.server.routes.Edge
import yams.server.routes.GameRoutes
import yams.server.routes.LiveRoutes
import yams.server.routes.StaticRoutes

import cats.effect.IO
import cats.effect.IOApp
import cats.effect.Resource
import cats.syntax.all.*
import org.http4s.HttpRoutes
import org.http4s.ember.server.EmberServerBuilder
import org.http4s.server.Server

import org.typelevel.log4cats.Logger
import org.typelevel.log4cats.slf4j.Slf4jLogger

/** Entry point: reads the configuration, wires the service and serves the REST and WebSocket routes. */
object Main extends IOApp.Simple:

  def run: IO[Unit] =
    for
      given Logger[IO] <- Slf4jLogger.create[IO]
      config           <- AppConfig.load
      _                <- checkStaticDir(config)
      _                <- application(config).useForever
    yield ()

  // Fails fast, logging the reason once, when the frontend directory is set but unusable.
  private def checkStaticDir(config: AppConfig)(using log: Logger[IO]): IO[Unit] =
    config.staticDir.traverse_(dir =>
      StaticRoutes.validate(dir).flatMap {
        case Right(ok)    => log.info(s"Serving frontend staticDir=$ok")
        case Left(reason) => log.error(reason) *> IO.raiseError(IllegalStateException(reason))
      }
    )

  /** Everything the process owns, released in reverse order on shutdown. */
  private def application(config: AppConfig)(using log: Logger[IO]): Resource[IO, Server] =
    for
      repo <- Resource.eval(InMemoryGameRepository.make)
      hub  <- Resource.eval(GameHub.make)
      ids  <- Resource.eval(IdSource.live)
      service = GameService(repo, hub, ids, cats.effect.Clock[IO])
      // evictLoop logs and survives failed rounds itself, so the discarded outcome hides nothing.
      _      <- service.evictLoop(config.evictionEvery, config.idleTimeout).compile.drain.background
      server <- EmberServerBuilder
        .default[IO]
        .withHost(config.host)
        .withPort(config.port)
        .withHttpWebSocketApp(ws =>
          Edge(
            GameRoutes(service) <+> LiveRoutes(service, ws) <+>
              config.staticDir.fold(HttpRoutes.empty[IO])(StaticRoutes(_))
          )
        )
        .build
      _ <- Resource.eval(log.info(s"Server started host=${config.host} port=${config.port}"))
    yield server
end Main
