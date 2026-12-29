package yams.core

/**
 * One player's column of boxes.
 *
 * @param boxes
 *   the filled boxes; a missing key is an empty box
 * @param extraYams
 *   the box crossed out by the extra Yams, once it has been used
 */
final case class ScoreSheet private (boxes: Map[Category, Points], extraYams: Option[Category]):

  /** The points in `c`, or `None` while the box is empty. */
  def get(c: Category): Option[Points] = boxes.get(c)

  /** The boxes still empty, in sheet order. */
  def emptyCategories: List[Category] = Category.values.toList.filterNot(boxes.contains)

  /** Fills the empty box `c`; fails with `CategoryAlreadyFilled` if it already holds a score. */
  def fill(c: Category, p: Points): Either[DomainError, ScoreSheet] =
    Either.cond(!boxes.contains(c), copy(boxes = boxes.updated(c, p)), DomainError.CategoryAlreadyFilled(c))

  /**
   * Records a second Yams: +50 and `crossOut` is set to 0. Allowed only when the Yams box holds 50, the extra
   * Yams is unused, and `crossOut` is an empty box other than Yams.
   */
  def applyExtraYams(crossOut: Category): Either[DomainError, ScoreSheet] =
    val yamsScored = boxes.get(Category.Yams).exists(_.value == ScoreSheet.YamsScore)
    val allowed    = yamsScored && extraYams.isEmpty && crossOut != Category.Yams && !boxes.contains(crossOut)
    Either.cond(
      allowed,
      copy(boxes = boxes.updated(crossOut, Points.Zero), extraYams = Some(crossOut)),
      DomainError.ExtraYamsNotAllowed,
    )

  /**
   * Replaces the points of the filled box `c`, or empties it when `points` is `None`; fails with
   * `CorrectionNotAllowed` when [[correctable]] does.
   */
  def correct(c: Category, points: Option[Points]): Either[DomainError, ScoreSheet] =
    correctable(c, deleting = points.isEmpty).map: _ =>
      points match
        case Some(p) => copy(boxes = boxes.updated(c, p))
        // Emptying the box the extra Yams crossed out takes the extra Yams back.
        case None => copy(boxes = boxes.removed(c), extraYams = extraYams.filterNot(_ == c))

  /**
   * Whether the box `c` may be changed: it must be filled; the box an extra Yams crossed out can only be
   * emptied; and the Yams box cannot change while there is an extra Yams, which depends on it.
   */
  private[core] def correctable(c: Category, deleting: Boolean): Either[DomainError, Unit] =
    val heldByExtraYams = extraYams.exists(crossOut => c == Category.Yams || (c == crossOut && !deleting))
    Either.cond(boxes.contains(c) && !heldByExtraYams, (), DomainError.CorrectionNotAllowed(c))

  /** Sum of the upper section, bonus excluded. */
  def upperTotal: Int = sectionTotal(Category.upper)

  /** 35 when the upper total reaches 63, otherwise 0. */
  def bonus: Int = if upperTotal >= ScoreSheet.UpperBonusThreshold then ScoreSheet.UpperBonusPoints else 0

  /** Sum of the lower section, including the 50 of an extra Yams. */
  def lowerTotal: Int =
    sectionTotal(Category.lower) + extraYams.fold(0)(_ => ScoreSheet.ExtraYamsPoints)

  /** Grand total: upper section, bonus and lower section. */
  def total: Int = upperTotal + bonus + lowerTotal

  /** How many boxes hold a score (an extra Yams cross-out counts as one). */
  def filled: Int = boxes.size

  /** True once every box is filled. */
  def isComplete: Boolean = filled == Category.values.length

  private def sectionTotal(cs: List[Category]): Int = cs.flatMap(boxes.get).map(_.value).sum
end ScoreSheet

object ScoreSheet:

  /** Upper total needed to earn the bonus. */
  val UpperBonusThreshold: Int = 63

  /** Points of the upper bonus. */
  val UpperBonusPoints: Int = 35

  /** Points added by an extra Yams. */
  val ExtraYamsPoints: Int = 50

  private val YamsScore: Int = 50

  /** A sheet with every box empty. */
  val empty: ScoreSheet = ScoreSheet(Map.empty, None)
