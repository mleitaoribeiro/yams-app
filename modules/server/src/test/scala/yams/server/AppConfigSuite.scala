package yams.server

import cats.effect.IO
import cats.syntax.all.*

import ciris.*
import com.comcast.ip4s.*
import munit.CatsEffectSuite
import scala.concurrent.duration.*

class AppConfigSuite extends CatsEffectSuite:

  /** Reads variables from `vars` instead of the process environment. */
  private def read(vars: Map[String, String]): IO[Either[ConfigError, AppConfig]] =
    AppConfig
      .from(name =>
        vars
          .get(name)
          .fold(ConfigValue.missing[String](ConfigKey.env(name)))(ConfigValue.loaded(ConfigKey.env(name), _))
      )
      .attempt[IO]

  test("every variable has a default"):
    read(Map.empty).map(config =>
      assertEquals(config, Right(AppConfig(host"0.0.0.0", port"8080", 24.hours, 1.hour, None)))
    )

  test("variables override the defaults"):
    val vars = Map(
      "YAMS_HTTP_HOST"         -> "127.0.0.1",
      "YAMS_HTTP_PORT"         -> "9000",
      "YAMS_GAME_IDLE_TIMEOUT" -> "90s",
      "YAMS_EVICTION_INTERVAL" -> "30m",
      "YAMS_STATIC_DIR"        -> "/opt/yams/static",
    )
    read(vars).map(config =>
      // Compared as text: a parsed address and the `host` literal are different Host subtypes.
      assertEquals(
        config.map(c =>
          (c.host.toString, c.port, c.idleTimeout, c.evictionEvery, c.staticDir.map(_.toString))
        ),
        Right(("127.0.0.1", port"9000", 90.seconds, 30.minutes, Some("/opt/yams/static"))),
      )
    )

  test("a blank YAMS_STATIC_DIR means unset"):
    List("", "   ").traverse_(blank =>
      read(Map("YAMS_STATIC_DIR" -> blank)).map(r => assertEquals(r.map(_.staticDir), Right(None)))
    )

  test("zero or negative durations are rejected"):
    val bad =
      for
        name  <- List("YAMS_GAME_IDLE_TIMEOUT", "YAMS_EVICTION_INTERVAL")
        value <- List("0s", "-5m")
      yield Map(name -> value)
    bad.traverse_(vars => read(vars).map(r => assert(r.isLeft, s"$vars accepted: $r")))

  test("an infinite duration is rejected"):
    read(Map("YAMS_EVICTION_INTERVAL" -> "Inf")).map(r => assert(r.isLeft, r.toString))
end AppConfigSuite
