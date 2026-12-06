import sbt.*

object Dependencies {

  object V {
    val cats            = "2.13.0"
    val munit           = "1.3.6"
    val munitScalacheck = "1.3.1"
  }

  val catsCore = "org.typelevel" %% "cats-core" % V.cats

  val munit           = "org.scalameta" %% "munit"            % V.munit
  val munitScalacheck = "org.scalameta" %% "munit-scalacheck" % V.munitScalacheck

}
