{ sub(/\r$/, "") }
FNR == 1 {
    if ($0 != "---") nextfile
    name = description = ""
    next
}
/^---$/ { nextfile }
match($0, /^name: +/) { name = substr($0, RLENGTH + 1) }
match($0, /^description: +/) { description = substr($0, RLENGTH + 1) }
name && description {
    if (name !~ /^setup-/) print name ": " description
    nextfile
}
