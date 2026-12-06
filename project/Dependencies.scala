import sbt.*

object Dependencies {

  object V {
    val cats            = "2.13.0"
    val catsEffect      = "3.7.1"
    val fs2             = "3.16.0"
    val http4s          = "0.23.39"
    val circe           = "0.14.17"
    val ciris           = "3.15.2"
    val log4cats        = "2.8.0"
    val logback         = "1.6.8"
    val munit           = "1.3.6"
    val munitCatsEffect = "2.2.1"
    val munitScalacheck = "1.3.1"
  }

  val catsCore = "org.typelevel" %% "cats-core" % V.cats

  val catsEffect     = "org.typelevel" %% "cats-effect"         % V.catsEffect
  val fs2Core        = "co.fs2"        %% "fs2-core"            % V.fs2
  val http4sEmber    = "org.http4s"    %% "http4s-ember-server" % V.http4s
  val http4sDsl      = "org.http4s"    %% "http4s-dsl"          % V.http4s
  val http4sCirce    = "org.http4s"    %% "http4s-circe"        % V.http4s
  val circeCore      = "io.circe"      %% "circe-core"          % V.circe
  val circeGeneric   = "io.circe"      %% "circe-generic"       % V.circe
  val circeParser    = "io.circe"      %% "circe-parser"        % V.circe
  val ciris          = "is.cir"        %% "ciris"               % V.ciris
  val log4catsSlf4j  = "org.typelevel" %% "log4cats-slf4j"      % V.log4cats
  val logbackClassic = "ch.qos.logback" % "logback-classic"     % V.logback

  val munit             = "org.scalameta" %% "munit"               % V.munit
  val munitScalacheck   = "org.scalameta" %% "munit-scalacheck"    % V.munitScalacheck
  val munitCatsEffect   = "org.typelevel" %% "munit-cats-effect"   % V.munitCatsEffect
  val catsEffectTestkit = "org.typelevel" %% "cats-effect-testkit" % V.catsEffect

}
