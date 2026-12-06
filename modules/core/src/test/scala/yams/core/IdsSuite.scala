package yams.core

import munit.FunSuite

class IdsSuite extends FunSuite:

  test("JoinCode.parse normalizes case and whitespace"):
    assertEquals(JoinCode.parse(" k7p2qx ").map(_.value), Right("K7P2QX"))

  test("JoinCode.parse rejects wrong length and characters outside the alphabet"):
    assertEquals(JoinCode.parse("K7P2Q"), Left(DomainError.InvalidJoinCode("K7P2Q")))
    assertEquals(JoinCode.parse("K7P2QO"), Left(DomainError.InvalidJoinCode("K7P2QO")))

  test("PlayerName.parse trims and rejects empty or longer than 20"):
    assertEquals(PlayerName.parse("  Marta ").map(_.value), Right("Marta"))
    assertEquals(PlayerName.parse("   "), Left(DomainError.InvalidPlayerName("   ")))
    val long = "a" * 21
    assertEquals(PlayerName.parse(long), Left(DomainError.InvalidPlayerName(long)))
    assert(PlayerName.parse("a" * 20).isRight)

  test("PlayerName.sameAs ignores case"):
    val result =
      for
        a <- PlayerName.parse("Marta")
        b <- PlayerName.parse(" MARTA ")
      yield a.sameAs(b)
    assertEquals(result, Right(true))

  test("PlayerName.parse rejects control characters inside the name"):
    List("Ana\nBea", "Ana\tBea", "An\u0000a", "\u007fAna", "Ana\u0085").foreach: raw =>
      assertEquals(PlayerName.parse(raw), Left(DomainError.InvalidPlayerName(raw)))
    // Surrounding whitespace, control characters included, is trimmed like any other.
    assertEquals(PlayerName.parse("Ana\n").map(_.value), Right("Ana"))
