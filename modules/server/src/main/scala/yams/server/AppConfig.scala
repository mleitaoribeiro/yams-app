package yams.server

import cats.effect.IO
import cats.syntax.all.*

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
 */
final case class AppConfig(host: Host, port: Port, idleTimeout: FiniteDuration, evictionEvery: FiniteDuration)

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
   * `YAMS_HTTP_HOST`, `YAMS_HTTP_PORT`, `YAMS_GAME_IDLE_TIMEOUT`, `YAMS_EVICTION_INTERVAL` from the
   * environment, with defaults.
   */
  val load: IO[AppConfig] = from(env(_)).load[IO]

  /** The settings read through `variable`, so tests can supply variables without a real environment. */
  private[server] def from(variable: String => ConfigValue[Effect, String]): ConfigValue[Effect, AppConfig] =
    (
      variable("YAMS_HTTP_HOST").as[Host].default(host"0.0.0.0"),
      variable("YAMS_HTTP_PORT").as[Port].default(port"8080"),
      variable("YAMS_GAME_IDLE_TIMEOUT").as(using positiveDuration).default(24.hours),
      variable("YAMS_EVICTION_INTERVAL").as(using positiveDuration).default(1.hour),
    ).parMapN(AppConfig.apply)
end AppConfig
