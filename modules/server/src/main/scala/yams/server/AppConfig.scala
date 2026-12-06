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
 *   a game nobody wrote to for this long is evicted
 * @param evictionEvery
 *   how often idle games are looked for
 */
final case class AppConfig(host: Host, port: Port, idleTimeout: FiniteDuration, evictionEvery: FiniteDuration)

object AppConfig:

  private given ConfigDecoder[String, Host] =
    ConfigDecoder[String, String].mapOption("host")(Host.fromString)

  private given ConfigDecoder[String, Port] =
    ConfigDecoder[String, String].mapOption("port")(Port.fromString)

  /**
   * `YAMS_HTTP_HOST`, `YAMS_HTTP_PORT`, `YAMS_GAME_IDLE_TIMEOUT`, `YAMS_EVICTION_INTERVAL`, with defaults.
   */
  val load: IO[AppConfig] =
    (
      env("YAMS_HTTP_HOST").as[Host].default(host"0.0.0.0"),
      env("YAMS_HTTP_PORT").as[Port].default(port"8080"),
      env("YAMS_GAME_IDLE_TIMEOUT").as[FiniteDuration].default(24.hours),
      env("YAMS_EVICTION_INTERVAL").as[FiniteDuration].default(1.hour),
    ).parMapN(AppConfig.apply).load[IO]
end AppConfig
