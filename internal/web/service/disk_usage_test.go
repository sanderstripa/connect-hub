package service

import "testing"

func TestDiskUsePercentMatchesDF(t *testing.T) {
	for _, c := range []struct {
		used, available uint64
		want            float64
	}{
		{0, 0, 0}, {0, 100, 0}, {37, 63, 37}, {36, 63, 37},
		{79, 21, 79}, {79, 20, 80}, {94, 5, 95}, {100, 0, 100},
	} {
		if got := diskUsePercent(c.used, c.available); got != c.want {
			t.Errorf("used=%d available=%d: got %v want %v", c.used, c.available, got, c.want)
		}
	}
}
