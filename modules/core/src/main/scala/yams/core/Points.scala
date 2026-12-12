package yams.core

/** A score entered in one box. Zero means the box was crossed out. */
opaque type Points = Int

object Points:

  /** Points of a crossed-out box. */
  val Zero: Points = 0

  /**
   * 0 or the sum of all five dice. Triângulo and Quadrado count every die, not only the matching ones, and
   * some roll with enough equal dice reaches every sum from 5 to 30.
   */
  private val DiceSums: Set[Int] = Set(0) ++ (5 to 30)

  /** The values a player may enter in `c`: 0 plus every score reachable with five dice. */
  def allowed(c: Category): Set[Int] =
    c match
      case Category.Ones          => multiples(1, 5)
      case Category.Twos          => multiples(2, 5)
      case Category.Threes        => multiples(3, 5)
      case Category.Fours         => multiples(4, 5)
      case Category.Fives         => multiples(5, 5)
      case Category.Sixes         => multiples(6, 5)
      case Category.ThreeOfAKind  => DiceSums
      case Category.FourOfAKind   => DiceSums
      case Category.FullHouse     => Set(0, 25)
      case Category.SmallStraight => Set(0, 30)
      case Category.LargeStraight => Set(0, 40)
      case Category.Yams          => Set(0, 50)
      case Category.Chance        => DiceSums

  /** Accepts `value` only if it is one of the [[allowed]] scores for `c`. */
  def validate(c: Category, value: Int): Either[DomainError, Points] =
    Either.cond(allowed(c).contains(value), value, DomainError.InvalidPoints(c, value))

  private def multiples(face: Int, count: Int): Set[Int] = (0 to count).map(_ * face).toSet
end Points

extension (p: Points)
  /** The raw score. */
  def value: Int = p
