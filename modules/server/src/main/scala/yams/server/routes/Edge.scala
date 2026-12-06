package yams.server.routes

import yams.server.ErrorMapping

import cats.effect.IO
import org.http4s.*
import org.http4s.server.middleware.EntityLimiter

import org.typelevel.log4cats.Logger

/**
 * What every request goes through, REST and WebSocket alike: a cap on the body size, the standard error body
 * for unmatched paths, and the only place that catches everything.
 */
object Edge:

  /** Largest request body read, in bytes; every command body is a few hundred bytes at most. */
  val MaxBodyBytes: Long = 16L * 1024

  /**
   * Serves `routes`. An unmatched request is 404 `NOT_FOUND`; a body over [[MaxBodyBytes]] is 413
   * `PAYLOAD_TOO_LARGE`; any other failure is logged once and becomes a generic 500 `INTERNAL_ERROR`.
   */
  def apply(routes: HttpRoutes[IO])(using log: Logger[IO]): HttpApp[IO] =
    val limited = EntityLimiter.httpRoutes(routes, MaxBodyBytes)
    HttpApp[IO](req => limited.run(req).getOrElse(ErrorMapping.notFound).handleErrorWith(failed))

  // The edge: the only place that catches everything, logs it once and hides it from the client.
  private def failed(t: Throwable)(using log: Logger[IO]): IO[Response[IO]] = t match
    case EntityLimiter.EntityTooLarge(_) => IO.pure(ErrorMapping.payloadTooLarge(MaxBodyBytes))
    case other                           =>
      log.error(other)("Unexpected failure while handling request").as(ErrorMapping.internalError)
end Edge
