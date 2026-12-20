package com.asg.duet;

import org.json.JSONArray;

public class Msg {
    public String role;
    public String text;
    public JSONArray images;
    public JSONArray sources;
    public boolean pending;

    public Msg(String role, String text) {
        this.role = role;
        this.text = text == null ? "" : text;
    }
}
