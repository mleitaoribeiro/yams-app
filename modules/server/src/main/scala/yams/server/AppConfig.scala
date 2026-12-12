package yams.server

import cats.effect.IO
import cats.syntax.all.*
import fs2.io.file.Path

import ciris.*
import com.comcast.ip4s.*
import scala.concurrent.duration.*

/**
 * Server settings, read once at startup.
 *
 * @param idleTimeout
 *   a game nobody wrote to for this long is evicted; positive
 * @param evictionEvery
 *   how often idle games are looked for; positive
 * @param staticDir
 *   directory of the built frontend to serve, or `None` to serve only the API
 */
final case class AppConfig(
    host: Host,
    port: Port,
    idleTimeout: FiniteDuration,
    evictionEvery: FiniteDuration,
    staticDir: Option[Path],
)

object AppConfig:

  private given ConfigDecoder[String, Host] =
    ConfigDecoder[String, String].mapOption("host")(Host.fromString)

  private given ConfigDecoder[String, Port] =
    ConfigDecoder[String, String].mapOption("port")(Port.fromString)

  // A zero interval would make the eviction loop spin, and a non-positive timeout would evict every game.
  private val positiveDuration: ConfigDecoder[String, FiniteDuration] =
    ConfigDecoder[String, FiniteDuration].mapOption("positive duration")(d =>
      Option.when(d > Duration.Zero)(d)
    )

  /**
   * `YAMS_HTTP_HOST`, `YAMS_HTTP_PORT`, `YAMS_GAME_IDLE_TIMEOUT`, `YAMS_EVICTION_INTERVAL`, `YAMS_STATIC_DIR`
   * from the environment, with defaults (no static directory).
   */
  val load: IO[AppConfig] = from(env(_)).load[IO]

  /** The settings read through `variable`, so tests can supply variables without a real environment. */
  private[server] def from(variable: String => ConfigValue[Effect, String]): ConfigValue[Effect, AppConfig] =
    (
      variable("YAMS_HTTP_HOST").as[Host].default(host"0.0.0.0"),
      variable("YAMS_HTTP_PORT").as[Port].default(port"8080"),
      variable("YAMS_GAME_IDLE_TIMEOUT").as(using positiveDuration).default(24.hours),
      variable("YAMS_EVICTION_INTERVAL").as(using positiveDuration).default(1.hour),
      // A blank value (`YAMS_STATIC_DIR=`) means unset: an empty path would be the working directory.
      variable("YAMS_STATIC_DIR").option.map(_.map(_.trim).filter(_.nonEmpty).map(Path(_))),
    ).parMapN(AppConfig.apply)
end AppConfig
