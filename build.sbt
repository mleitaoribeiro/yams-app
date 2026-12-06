import org.typelevel.sbt.tpolecat.*

ThisBuild / scalaVersion      := "3.9.0"
ThisBuild / organization      := "yams"
ThisBuild / version           := "0.1.0-SNAPSHOT"
ThisBuild / semanticdbEnabled := true
// Warnings are errors everywhere so "zero warnings" is enforced locally, not only in CI.
ThisBuild / tpolecatDefaultOptionsMode := CiMode

val commonSettings = Seq(
  scalacOptions ++= Seq("-Wunused:all", "-Wvalue-discard", "-Wnonunit-statement")
)

lazy val core = (project in file("modules/core"))
  .settings(commonSettings)
  .settings(
    name := "yams-core",
    libraryDependencies ++= Seq(Dependencies.catsCore) ++
      Seq(Dependencies.munit, Dependencies.munitScalacheck).map(_ % Test),
  )

lazy val server = (project in file("modules/server"))
  .dependsOn(core)
  .settings(commonSettings)
  .settings(name := "yams-server")

lazy val root = (project in file("."))
  .aggregate(core, server)
  .settings(name := "yams-app", publish / skip := true)

addCommandAlias("check", "; scalafmtCheckAll; scalafmtSbtCheck; scalafixAll --check; test")

// Workaround: this repo uses the sha256 git object format, which JGit (used by sbt-scalafix only for
// shell tab-completion of git refs) cannot parse and which aborts project loading. Point the
// completion at a non-git directory. Remove once JGit supports sha256 repositories.
ThisBuild / SettingKey[_root_.scalafix.internal.sbt.JGitCompletion]("scalafixJGitCompletion") :=
  new _root_.scalafix.internal.sbt.JGitCompletion(
    java.nio.file.Paths.get(System.getProperty("java.io.tmpdir"))
  )
