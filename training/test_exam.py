"""Small deterministic checks for the release decision, independent of the outcome of the run."""
import unittest
import numpy as np
from exam import alerts, calibration, improvement, passes, score


class ExamTest(unittest.TestCase):
    def test_crossings_and_missed_coins(self):
        times = np.arange(7)
        coins = np.array([1, 1, 1, 1, 2, 2, 3])
        odds = np.array([.7, .8, .1, .9, .2, .1, .1])
        y = np.array([0, 1, 1, 1, 1, 1, 0])
        self.assertEqual(alerts(y, odds, coins, times, .6, .3),
                         dict(rang=2, right=1, false=1, precision=.5, fell=2, warned=1, missed=1))
        self.assertIsNone(alerts(y, odds, coins, times, .99, .3)['precision'])

    def test_coin_bootstrap(self):
        # The longer history wins on average per observation, but a resampled exam
        # can consist entirely of the other coin. Row-wise resampling would miss this.
        coins = np.r_[np.zeros(99), 1]
        y = np.zeros(len(coins))
        result = improvement(y, coins, 1-coins, coins)
        self.assertAlmostEqual(result['gain'], .98)
        self.assertEqual(result['equalCoinGain'], 0)
        self.assertEqual(result['interval'], [-1., 1.])

    def test_small_bins_count(self):
        self.assertAlmostEqual(calibration(np.array([1, 0]), np.array([0., 1.]))['error'], 1.)

    def test_gate(self):
        ids = np.arange(40)
        y = ids % 2
        odds = dict(fate=y, simple=1-y, average=np.full(len(y), .5))
        row = score(y, ids, ids, odds, [.6,.3])
        self.assertTrue(passes(row))
        row['fate']['warnings']['rang'] = 14
        self.assertFalse(passes(row))
        row['fate']['warnings']['rang'] = 20
        row['fate']['warnings']['precision'] = .69
        self.assertFalse(passes(row))
        odds['simple'] = y
        self.assertFalse(passes(score(y, ids, ids, odds, [.6,.3])))


if __name__ == '__main__':
    unittest.main()
