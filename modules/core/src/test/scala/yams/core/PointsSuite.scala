package yams.core

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PointsSuite extends ScalaCheckSuite:

  test("upper boxes accept multiples of the face from 0 to 5×face"):
    assertEquals(Points.allowed(Category.Fours), Set(0, 4, 8, 12, 16, 20))

  test("ThreeOfAKind accepts 0 and 3×face"):
    assertEquals(Points.allowed(Category.ThreeOfAKind), Set(0, 3, 6, 9, 12, 15, 18))

  test("FourOfAKind accepts 0 and 4×face"):
    assertEquals(Points.allowed(Category.FourOfAKind), Set(0, 4, 8, 12, 16, 20, 24))

  test("fixed boxes accept 0 or their value"):
    assertEquals(Points.allowed(Category.FullHouse), Set(0, 25))
    assertEquals(Points.allowed(Category.SmallStraight), Set(0, 30))
    assertEquals(Points.allowed(Category.LargeStraight), Set(0, 40))
    assertEquals(Points.allowed(Category.Yams), Set(0, 50))

  test("Chance accepts 0 and 5 to 30"):
    assertEquals(Points.allowed(Category.Chance), Set(0) ++ (5 to 30).toSet)

  property("validate accepts exactly the allowed values"):
    forAll(Gen.oneOf(Category.values.toList), Gen.choose(-10, 60)): (c, n) =>
      Points.validate(c, n).isRight == Points.allowed(c).contains(n)

  test("validate rejects with InvalidPoints"):
    assertEquals(
      Points.validate(Category.FullHouse, 24),
      Left(DomainError.InvalidPoints(Category.FullHouse, 24)),
    )

  test("0 (cross-out) is valid in every category"):
    Category.values.foreach(c => assert(Points.validate(c, 0).isRight, c))
end PointsSuite
