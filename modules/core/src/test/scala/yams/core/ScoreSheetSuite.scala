package yams.core

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ScoreSheetSuite extends ScalaCheckSuite:

  private def pts(c: Category, n: Int): Points =
    Points.validate(c, n).fold(e => fail(s"invalid test points: $e"), identity)

  private def filled(entries: (Category, Int)*): ScoreSheet =
    entries.foldLeft(ScoreSheet.empty): (sheet, entry) =>
      sheet.fill(entry._1, pts(entry._1, entry._2)).fold(e => fail(s"fill failed: $e"), identity)

  private val threeOfEachFace: List[(Category, Int)] =
    Category.upper.zip(List(3, 6, 9, 12, 15, 18))

  test("fill sets an empty box"):
    val sheet = filled(Category.Fours -> 8)
    assertEquals(sheet.get(Category.Fours).map(_.value), Some(8))
    assert(!sheet.emptyCategories.contains(Category.Fours))

  test("fill rejects a filled box with CategoryAlreadyFilled(c)"):
    val sheet = filled(Category.Fours -> 8)
    assertEquals(
      sheet.fill(Category.Fours, pts(Category.Fours, 4)),
      Left(DomainError.CategoryAlreadyFilled(Category.Fours)),
    )

  test("emptyCategories lists empty boxes in sheet order"):
    assertEquals(ScoreSheet.empty.emptyCategories, Category.values.toList)

  test("filled counts the boxes holding a score, a cross-out included"):
    assertEquals(ScoreSheet.empty.filled, 0)
    val extra = filled(Category.Yams -> 50).applyExtraYams(Category.Chance)
    assertEquals(extra.map(_.filled), Right(2))

  test("bonus is 35 when upper total is exactly 63"):
    val sheet = filled(threeOfEachFace*)
    assertEquals(sheet.upperTotal, 63)
    assertEquals(sheet.bonus, 35)

  test("bonus is 0 when upper total is 62"):
    val sheet = filled(threeOfEachFace.map((c, n) => if c == Category.Ones then c -> 2 else c -> n)*)
    assertEquals(sheet.upperTotal, 62)
    assertEquals(sheet.bonus, 0)

  test("extra Yams adds 50 and sets the crossed-out box to 0"):
    val result = filled(Category.Yams -> 50).applyExtraYams(Category.Chance)
    val sheet  = result.fold(e => fail(s"unexpected $e"), identity)
    assertEquals(sheet.get(Category.Chance), Some(Points.Zero))
    assertEquals(sheet.extraYams, Some(Category.Chance))
    assertEquals(sheet.lowerTotal, 100)

  test("extra Yams rejected when Yams box is empty"):
    assertEquals(ScoreSheet.empty.applyExtraYams(Category.Chance), Left(DomainError.ExtraYamsNotAllowed))

  test("extra Yams rejected when Yams box is 0"):
    assertEquals(
      filled(Category.Yams -> 0).applyExtraYams(Category.Chance),
      Left(DomainError.ExtraYamsNotAllowed),
    )

  test("extra Yams rejected when already used once"):
    val once = filled(Category.Yams -> 50).applyExtraYams(Category.Chance)
    assertEquals(once.flatMap(_.applyExtraYams(Category.Ones)), Left(DomainError.ExtraYamsNotAllowed))

  test("extra Yams rejected when the crossed-out box is already filled"):
    assertEquals(
      filled(Category.Yams -> 50, Category.Chance -> 20).applyExtraYams(Category.Chance),
      Left(DomainError.ExtraYamsNotAllowed),
    )

  test("extra Yams rejected when crossing out Yams itself"):
    assertEquals(
      filled(Category.Yams -> 50).applyExtraYams(Category.Yams),
      Left(DomainError.ExtraYamsNotAllowed),
    )

  test("isComplete only when all 13 boxes are filled"):
    val all = Category.values.toList.map(c => c -> 0)
    assert(!filled(all.tail*).isComplete)
    assert(filled(all*).isComplete)

  test("extra Yams cross-out counts as a filled box"):
    val almost = filled(Category.values.toList.filterNot(_ == Category.Chance).map(c =>
      c -> (if c == Category.Yams then 50 else 0)
    )*)
    assert(!almost.isComplete)
    assert(almost.applyExtraYams(Category.Chance).exists(_.isComplete))

  test("correct replaces or empties a filled box"):
    val sheet = filled(Category.Fours -> 8, Category.Chance -> 20)
    assertEquals(
      sheet.correct(Category.Fours, Some(pts(Category.Fours, 12))),
      Right(filled(Category.Fours -> 12, Category.Chance -> 20)),
    )
    assertEquals(sheet.correct(Category.Fours, None), Right(filled(Category.Chance -> 20)))

  test("correct refuses an empty box with CorrectionNotAllowed(c)"):
    val refused = Left(DomainError.CorrectionNotAllowed(Category.Fours))
    assertEquals(ScoreSheet.empty.correct(Category.Fours, None), refused)
    assertEquals(ScoreSheet.empty.correct(Category.Fours, Some(pts(Category.Fours, 4))), refused)

  test("correct leaves the other boxes of a sheet with an extra Yams open to change"):
    val sheet = filled(Category.Yams -> 50, Category.Fours -> 8).applyExtraYams(Category.Chance)
    val after = sheet.flatMap(_.correct(Category.Fours, None))
    assertEquals(after.map(s => (s.extraYams, s.total)), Right((Some(Category.Chance), 100)))

  private val genSheet: Gen[ScoreSheet] =
    for
      cats    <- Gen.someOf(Category.values.toList)
      entries <- Gen.sequence[List[(Category, Int)], (Category, Int)](
        cats.toList.map(c => Gen.oneOf(Points.allowed(c).toList).map(n => c -> n))
      )
      base = filled(entries*)
      crossOut <- Gen.oneOf(Category.values.toList)
      withExtra = base.applyExtraYams(crossOut).getOrElse(base)
      useExtra <- Gen.oneOf(true, false)
    yield if useExtra then withExtra else base

  property("total == upperTotal + bonus + lowerTotal"):
    forAll(genSheet): sheet =>
      sheet.total == sheet.upperTotal + sheet.bonus + sheet.lowerTotal

  property("bonus applies iff upper total >= 63"):
    forAll(genSheet): sheet =>
      (sheet.bonus == 35) == (sheet.upperTotal >= 63)
end ScoreSheetSuite
