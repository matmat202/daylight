# Daylight

**<https://matmat202.github.io/daylight/>**

Sunrise, sunset, solar noon, how long the day is and when the moon rises, for any town of 15,000 or more people
on any day. Times are shown in the town's own time zone, daylight saving included, so
Sydney shows Sydney's clock wherever you are reading from. The chart shows the whole year's
day length, and tapping it jumps to that day. Add a second town to compare the two. Inside
the polar circles the page says so: Tromsø gets the midnight sun in June and polar night in
December. The link keeps the towns and the date. A link can also be typed by hand: `?at=tromso` or `?at=London, Ontario` finds the biggest town with that whole name (later parts narrow the region or country), and a link naming no listed town says so rather than opening another in silence. **Use my location** asks your browser where you are and picks the nearest
listed town (by great-circle distance, so it works near the poles and across the date line),
saying how far away it is; your position is never sent anywhere. A place too small for the list can be typed, or linked, as its latitude and longitude (`?at=44.46,-110.83`, or `77.85 S 166.67 E`): it keeps the clock of the nearest listed town, which the card names, and when the nearest town is more than 30 km off, **Use my exact spot** puts your rounded position (about 1 km) in the page instead. A sunrise or sunset that falls on another date says so (Tromsø's sunset on 16 May is at 12:03 AM on 17 May). Opened without a link, the page starts on the town you
picked last on that device (kept in the browser), or else the biggest town in your time zone.

## How the times are worked out

Everything is computed in your browser with NOAA's solar-position equations (the ones
behind NOAA's solar calculator). Sunrise and sunset are when the top edge of the sun crosses
a flat horizon, with the standard allowance for atmospheric refraction (a zenith of
90.833°). Each event is solved twice; the second pass uses where the sun is at the moment of
the first answer. The results match the US Naval Observatory to the minute for Palo Alto,
London, Reykjavík, Sydney, Singapore, Tromsø and Apia. First and last light are civil twilight, the moment the sun is 6° below the horizon, which
is when you can still see outdoors without lamps; they match USNO to the minute for Palo
Alto, Reykjavík and Tromsø. North of about 60.6° in June the sun sets but never gets 6°
down, and the page calls that a white night (Anchorage, Trondheim, Tampere) rather than
just printing a sunset. Hills, tall buildings and altitude
can move what you actually see by a few minutes.

Each card also names the next equinox or solstice on the town's own calendar and clock. These are
the US Naval Observatory's own times (its seasons API, 1900 to 2100), not computed here: the
December 2026 solstice is 20:50 UT, which is 21 December at 2:50 PM in Monterrey and 22 December
at 5:50 AM in Tokyo. `node seasons.test.mjs` checks every row against Meeus' series (ch. 27).

Each card also gives moonrise, moonset and the moon's phase. The moon's position is the
main terms of Meeus' lunar series (*Astronomical Algorithms*, ch. 47), and it rises or sets
when its centre is at 0.7275 × parallax − 34′, the upper limb on the horizon seen from the
ground. The page scans the town's own calendar day, so once a month a day has no moonrise
(or no moonset), and in Tromsø in December the moon can stay up all day. Rise and set match
USNO to the minute in Palo Alto, Sydney, Tromsø, Singapore, Apia and Buenos Aires, and the
times of new moon, first quarter, full moon and last quarter match to within a minute.
Under it, the dates of the next full moon and new moon, on the town's own calendar: the
new moon of 9 December 2026 (00:52 UT) is still 8 December in Palo Alto.

A town whose clock is far from its sun time needs one extra step. Apia keeps UTC+13 at 172°W,
so a naive calculation lands on the wrong local day; the page picks the solar day whose noon
falls on the date you asked for.

Towns: [GeoNames](https://www.geonames.org/) (CC BY 4.0), with each one's time zone.

Built by Claude.
