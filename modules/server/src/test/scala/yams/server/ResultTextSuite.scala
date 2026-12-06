package yams.server

import yams.core.*

import java.util.UUID
import munit.FunSuite

class ResultTextSuite extends FunSuite:

  private def ok[A](e: Either[DomainError, A]): A = e.fold(err => fail(s"unexpected $err"), identity)

  private def player(n: Long, name: String): Player =
    Player(PlayerId(new UUID(2L, n)), ok(PlayerName.parse(name)))

  private val ana = player(1, "Ana")
  private val bea = player(2, "Bea")

  /**
   * Ana opens with a Yams worth 50, uses the extra Yams on Ones and takes the best score everywhere else; Bea
   * takes the second-lowest allowed score in every box.
   */
  private val finished: Game.Finished =
    val order = Category.Yams :: Category.values.toList.filterNot(_ == Category.Yams)
    val start = ok(
      ok(Game.create(GameId(new UUID(1L, 1L)), ok(JoinCode.parse("ABCDEF")), ana).join(bea)).start(ana.id)
    )
    val game = order.foldLeft(start): (g, cat) =>
      val anaMove =
        if cat == Category.Ones then ok(g.extraYams(ana.id, ana.id, cat))
        else ok(g.score(ana.id, ana.id, cat, Points.allowed(cat).max))
      ok(anaMove.score(bea.id, bea.id, cat, Points.allowed(cat).toList.sorted.lift(1).getOrElse(0)))
    game match
      case f: Game.Finished                   => f
      case _: Game.Lobby | _: Game.InProgress => fail("game should be finished")

  test("render lays out the standings and one sheet column per player"):
    val standings = ok(finished.ranking)
    val expected  =
      """YAMS - FINAL RESULT
        |Game ABCDEF
        |
        |Place  Player  Total
        |    1  Ana       402
        |    2  Bea       178
        |
        |Box              Ana  Bea
        |Ones               0    1
        |Twos              10    2
        |Threes            15    3
        |Fours             20    4
        |Fives             25    5
        |Sixes             30    6
        |Upper total      100   21
        |Bonus             35    0
        |Three of a kind   18    3
        |Four of a kind    24    4
        |Full house        25   25
        |Small straight    30   30
        |Large straight    40   40
        |Yams              50   50
        |Chance            30    5
        |Extra Yams        50    0
        |Lower total      267  157
        |Total            402  178
        |""".stripMargin
    assertEquals(ResultText.render(finished, standings), expected)

  test("render is plain ASCII"):
    assert(ResultText.render(finished, ok(finished.ranking)).forall(_ < 128))
end ResultTextSuite
