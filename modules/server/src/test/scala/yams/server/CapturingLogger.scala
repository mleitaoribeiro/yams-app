package yams.server

import cats.effect.IO
import cats.effect.Ref

import org.typelevel.log4cats.Logger

/** A logger that records every entry in memory, so tests can assert what was logged. */
final class CapturingLogger private (entries: Ref[IO, Vector[CapturingLogger.Entry]]) extends Logger[IO]:

  /** Everything logged so far, oldest first. */
  def logged: IO[Vector[CapturingLogger.Entry]] = entries.get

  private def record(level: String, t: Option[Throwable], message: => String): IO[Unit] =
    entries.update(_ :+ CapturingLogger.Entry(level, t, message))

  def error(t: Throwable)(message: => String): IO[Unit] = record("error", Some(t), message)
  def warn(t: Throwable)(message: => String): IO[Unit]  = record("warn", Some(t), message)
  def info(t: Throwable)(message: => String): IO[Unit]  = record("info", Some(t), message)
  def debug(t: Throwable)(message: => String): IO[Unit] = record("debug", Some(t), message)
  def trace(t: Throwable)(message: => String): IO[Unit] = record("trace", Some(t), message)
  def error(message: => String): IO[Unit]               = record("error", None, message)
  def warn(message: => String): IO[Unit]                = record("warn", None, message)
  def info(message: => String): IO[Unit]                = record("info", None, message)
  def debug(message: => String): IO[Unit]               = record("debug", None, message)
  def trace(message: => String): IO[Unit]               = record("trace", None, message)
end CapturingLogger

object CapturingLogger:

  /** One log call. */
  final case class Entry(level: String, throwable: Option[Throwable], message: String)

  /** An empty capturing logger. */
  def make: IO[CapturingLogger] = Ref[IO].of(Vector.empty[Entry]).map(CapturingLogger(_))
