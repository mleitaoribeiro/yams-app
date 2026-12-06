package yams.server

import yams.core.*

/**
 * The printable final result: a standings table and one sheet column per player. Labels are English ASCII
 * (the frontend does its own wording); player names are printed as entered, accents included, so the text is
 * UTF-8 and columns are padded by character count.
 */
object ResultText:

  private val Gap = "  "

  /** How a table column is padded: text on the left, numbers on the right. */
  private enum Align:
    case Left, Right

  /**
   * Renders the result of `game`. Standings are listed as ranked (tied players share a place); sheet columns
   * follow turn order. The "Extra Yams" row shows 50 once the extra Yams was used and 0 otherwise, so every
   * cell of the sheet table holds a number. The text ends with a newline.
   */
  def render(game: Game.Finished, standings: List[Standing]): String =
    val header = List(
      "YAMS - FINAL RESULT",
      s"Game ${game.joinCode.value}",
      "",
    )
    (header ++ standingsTable(standings) ++ List("") ++ sheetTable(game)).mkString("", "\n", "\n")

  private def standingsTable(standings: List[Standing]): List[String] =
    table(
      List(Align.Right, Align.Left, Align.Right),
      List("Place", "Player", "Total") ::
        standings.map(s => List(s.place.toString, s.player.name.value, s.total.toString)),
    )

  private def sheetTable(game: Game.Finished): List[String] =
    val sheets = game.players.toList.map(p => game.sheets.getOrElse(p.id, ScoreSheet.empty))
    val names  = game.players.toList.map(_.name.value)
    val rows   = sheetRows.map((label, cell) => label :: sheets.map(s => cell(s).toString))
    table(Align.Left :: names.map(_ => Align.Right), ("Box" :: names) :: rows)

  private def box(c: Category): ScoreSheet => Int = _.get(c).fold(0)(_.value)

  private val sheetRows: List[(String, ScoreSheet => Int)] =
    List(
      "Ones"            -> box(Category.Ones),
      "Twos"            -> box(Category.Twos),
      "Threes"          -> box(Category.Threes),
      "Fours"           -> box(Category.Fours),
      "Fives"           -> box(Category.Fives),
      "Sixes"           -> box(Category.Sixes),
      "Upper total"     -> (_.upperTotal),
      "Bonus"           -> (_.bonus),
      "Three of a kind" -> box(Category.ThreeOfAKind),
      "Four of a kind"  -> box(Category.FourOfAKind),
      "Full house"      -> box(Category.FullHouse),
      "Small straight"  -> box(Category.SmallStraight),
      "Large straight"  -> box(Category.LargeStraight),
      "Yams"            -> box(Category.Yams),
      "Chance"          -> box(Category.Chance),
      "Extra Yams"      -> (s => s.extraYams.fold(0)(_ => ScoreSheet.ExtraYamsPoints)),
      "Lower total"     -> (_.lowerTotal),
      "Total"           -> (_.total),
    )

  /** Pads every column to its widest cell; `rows` all have one cell per entry of `aligns`. */
  private def table(aligns: List[Align], rows: List[List[String]]): List[String] =
    val widths = aligns.indices.toList.map(i => rows.flatMap(_.lift(i)).map(_.length).maxOption.getOrElse(0))
    rows.map: row =>
      aligns
        .zip(widths)
        .zip(row)
        .map:
          case ((Align.Left, width), cell)  => cell.padTo(width, ' ')
          case ((Align.Right, width), cell) => " " * (width - cell.length) + cell
        .mkString(Gap)
        .stripTrailing
end ResultText
