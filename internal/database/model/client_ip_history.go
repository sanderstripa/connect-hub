package model

// ClientIPHistory is independent of the short-lived IP-limit tracking tables.
type ClientIPHistory struct {
	ClientID  int    `gorm:"primaryKey;autoIncrement:false" json:"-"`
	IP        string `gorm:"primaryKey;size:45" json:"ip"`
	FirstSeen int64  `gorm:"not null" json:"firstSeen"`
	LastSeen  int64  `gorm:"not null;index" json:"lastSeen"`
}

func (ClientIPHistory) TableName() string { return "client_ip_histories" }
